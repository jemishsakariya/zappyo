/**
 * The route review of P8-BE-01: the routes the API registers, the OpenAPI document and the route rows of
 * kyp/backend/api-design.md must tell the same story. A new route without a row, a row without a route, a
 * permission or a rate-limit bucket the row does not name, or an error code no document names fails here.
 */
import { ERROR_CODES } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { isRouteAccess } from './common/auth/permission-guard.js';
import { DEFAULT_RATE_LIMITS } from './common/rate-limit/buckets.js';
import { DOCS_ROUTE } from './common/openapi/openapi.js';
import {
  codeSpansOf,
  documentPathOf,
  readApiDesignText,
  readDocumentedRoutes,
  type DocumentedRoute,
} from '#test/helpers/api-design-doc.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';

/** Routes the app has that are not API endpoints: Swagger UI's own pages (off in production). */
function isSwaggerUiRoute(url: string): boolean {
  return url === DOCS_ROUTE || url.startsWith(`${DOCS_ROUTE}/`);
}

/** Server-to-server routes: outside `/v1/`, hidden from the API document (api-design.md, Internal calls). */
function isInternalRoute(url: string): boolean {
  return url.startsWith('/internal/');
}

const GLOBAL_BUCKETS: ReadonlySet<string> = new Set(['global-public', 'global-admin']);
const BUCKETS: ReadonlySet<string> = new Set(Object.keys(DEFAULT_RATE_LIMITS));

let testApp: TestApp;
let documented: Map<string, DocumentedRoute>;

function keyOf(method: string, path: string): string {
  return `${method} ${path}`;
}

/** The registered routes, written as the document writes them, without Swagger UI. */
function registered(): { key: string; url: string; rateLimit: string | undefined }[] {
  return testApp.app.registeredRoutes
    .filter((route) => !isSwaggerUiRoute(route.url))
    .map((route) => ({
      key: keyOf(route.method, documentPathOf(route.url)),
      url: route.url,
      rateLimit: route.rateLimit,
    }));
}

function documentedRow(key: string): DocumentedRoute {
  const row = documented.get(key);
  if (row === undefined) {
    throw new Error(`${key} has no row in kyp/backend/api-design.md`);
  }
  return row;
}

beforeAll(async () => {
  testApp = await buildTestApp();
  await testApp.app.ready();
  const rows = readDocumentedRoutes();
  documented = new Map(rows.map((row) => [keyOf(row.method, row.path), row]));
});

afterAll(async () => {
  await testApp.close();
});

describe('the route catalogue (kyp/backend/api-design.md)', () => {
  it('lists each method and path once', () => {
    const rows = readDocumentedRoutes();
    const keys = rows.map((row) => keyOf(row.method, row.path));
    const repeated = keys.filter((key, index) => keys.indexOf(key) !== index);
    expect(rows.length).toBeGreaterThan(250);
    expect(repeated).toEqual([]);
  });

  it('has a row for every registered route', () => {
    const missing = registered()
      .map((route) => route.key)
      .filter((key) => !documented.has(key));
    expect(missing).toEqual([]);
  });

  it('has a registered route for every row', () => {
    const keys = new Set(registered().map((route) => route.key));
    const unbuilt = [...documented.values()]
      .filter((row) => !keys.has(keyOf(row.method, row.path)))
      .map((row) => `${keyOf(row.method, row.path)} (line ${String(row.line)})`);
    expect(unbuilt).toEqual([]);
  });
});

describe('the OpenAPI document', () => {
  it('lists every route except the internal ones', () => {
    const paths: [string, unknown][] = Object.entries(testApp.app.swagger().paths ?? {});
    const inDocument = paths
      .flatMap(([path, operations]) =>
        typeof operations === 'object' && operations !== null
          ? Object.keys(operations).map((method) => keyOf(method.toUpperCase(), path))
          : [],
      )
      .filter((key) => !isSwaggerUiRoute(key.split(' ')[1] ?? ''))
      .sort();
    const expected = registered()
      .filter((route) => !isInternalRoute(route.url))
      .map((route) => route.key)
      .sort();
    expect(inDocument).toEqual(expected);
  });

  it('documents each internal route as internal', () => {
    const wrong = registered()
      .filter((route) => isInternalRoute(route.url))
      .map((route) => documentedRow(route.key))
      .filter((row) => !row.access.startsWith('internal'))
      .map((row) => keyOf(row.method, row.path));
    expect(wrong).toEqual([]);
  });
});

describe('each admin route’s access', () => {
  it('names the route’s permission in its row', () => {
    const wrong = testApp.app.adminRoutes
      .filter((route) => route.method !== 'HEAD')
      .flatMap((route) => {
        const row = documentedRow(keyOf(route.method, documentPathOf(route.url)));
        if (route.access === 'public') {
          return row.access.startsWith('public')
            ? []
            : [`${row.path}: public, not "${row.access}"`];
        }
        if (route.access === 'authenticated' || route.access === 'any-session') {
          // A signed-in route: the row says which session, or which permissions the service checks.
          return row.access.startsWith('public') ? [`${row.path}: needs a session`] : [];
        }
        return codeSpansOf(row.access).includes(route.access)
          ? []
          : [`${route.method} ${row.path}: needs ${route.access}, row says "${row.access}"`];
      });
    expect(wrong).toEqual([]);
  });

  it('declares a valid access on every admin route', () => {
    expect(testApp.app.adminRoutes.every((route) => isRouteAccess(route.access))).toBe(true);
  });
});

describe('rate-limit buckets', () => {
  it('are named in the row of every route that uses one, and only there', () => {
    const wrong = registered().flatMap((route) => {
      const row = documentedRow(route.key);
      const namedBuckets = codeSpansOf(row.access).filter((word) => BUCKETS.has(word));
      const expected = route.rateLimit === undefined ? [] : [route.rateLimit];
      return JSON.stringify(namedBuckets) === JSON.stringify(expected)
        ? []
        : [
            `${route.key}: bucket ${String(route.rateLimit)}, row names [${namedBuckets.join(', ')}]`,
          ];
    });
    expect(wrong).toEqual([]);
  });

  it('are each used by at least one route, apart from the two global ones', () => {
    const used = new Set(registered().map((route) => route.rateLimit));
    const unused = [...BUCKETS].filter(
      (bucket) => !GLOBAL_BUCKETS.has(bucket) && !used.has(bucket),
    );
    expect(unused).toEqual([]);
  });
});

describe('error codes', () => {
  it('are each named in kyp/api-design.md or kyp/backend/api-design.md', () => {
    const text = readApiDesignText();
    const unnamed = ERROR_CODES.filter((code) => !text.includes(code));
    expect(unnamed).toEqual([]);
  });
});
