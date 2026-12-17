/**
 * Generic checks over every registered route's schemas (P8-BE-01), so a new route is covered without a new
 * test: request bodies are strict, and no response can carry a secret, a hash, a storage key or an
 * internal-only field. Responses are serialised through their Zod schema, which drops every field the
 * schema does not name, so checking the schema checks every answer. The per-module `INTERNAL_FIELDS`
 * tests (games, categories) stay: they check the mappers with real rows.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { RegisteredRoute } from './common/http/route-list.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';

/** Field names no response may carry, admin or public: secrets, hashes, storage keys, raw addresses. */
const NEVER_ANSWERED: readonly RegExp[] = [
  /hash$/i,
  /encrypted/i,
  /^password/i,
  /^(storageKey|storagePrefix|storageBucket)$/,
  /^quarantine/i,
  /^(ip|ipAddress|remoteAddress)$/i,
  /^(sessionToken|tokenId)$/,
  /^secret$/,
];

/** The one route that answers a secret: two-factor enrolment shows it once for the authenticator app. */
const SECRET_ALLOWED = new Set(['POST /v1/admin/auth/totp/enrol secret']);

/**
 * The one body that drops unknown keys instead of refusing them: browsers write CSP reports, not our
 * clients, and each browser adds its own fields. The schema reads only the fields it lists and the API
 * stores nothing else (packages/validation/src/security/csp-reports.schemas.ts, decision 0031 section 3).
 */
const LOOSE_BODY_ALLOWED: ReadonlySet<string> = new Set(['POST /v1/security/csp-reports']);

/** Fields only the admin panel may see: who did what, moderation notes, scores and checks. */
const ADMIN_ONLY: ReadonlySet<string> = new Set([
  'deletedAt',
  'filesDeletedAt',
  'scanResult',
  'scanStatus',
  'reviewNotes',
  'internalNotes',
  'notes',
  'disabledReason',
  'isDisabled',
  'createdByAdminId',
  'uploadedByAdminId',
  'updatedByAdminId',
  'adminUserId',
  'createdBy',
  'updatedBy',
  'networkAllowlist',
  'extraHeaders',
  'externalCheckStatus',
  'externalCheckReason',
  'trendingScore',
  'popularityScore',
  'userAgent',
  'requestId',
]);

/**
 * Public routes that answer a database `id`, and why. Any other public route answering one fails: public
 * answers name things by slug (kyp/backend/api-design.md).
 */
const PUBLIC_ID_ALLOWED: ReadonlySet<string> = new Set([
  // The page's analytics events name the category and the game (decision 0030 section 2).
  'GET /v1/categories/:slug',
  'GET /v1/games/:slug',
  // The player's own account.
  'POST /v1/auth/login',
  'GET /v1/auth/session',
  'PATCH /v1/auth/account',
  // Ad campaign ids, which the ad events report (P5-BE-06).
  'GET /v1/ads/config',
  // The developer's own submission files and upload sessions, behind their status or upload token.
  'POST /v1/submissions/status',
  'POST /v1/submissions/:submissionId/upload-sessions',
  'GET /v1/submissions/:submissionId/upload-sessions/:uploadSessionId',
]);

let testApp: TestApp;

beforeAll(async () => {
  testApp = await buildTestApp();
  await testApp.app.ready();
});

afterAll(async () => {
  await testApp.close();
});

function routeName(route: RegisteredRoute): string {
  return `${route.method} ${route.url}`;
}

function isPublicRoute(route: RegisteredRoute): boolean {
  return route.url.startsWith('/v1/') && !route.url.startsWith('/v1/admin/');
}

/** The route's response schemas, one per status code. */
function responseSchemasOf(route: RegisteredRoute): unknown[] {
  const response: unknown = route.schema?.response;
  if (typeof response !== 'object' || response === null) {
    return [];
  }
  const schemas: unknown[] = Object.values(response);
  return schemas;
}

function asZodSchema(value: unknown): z.ZodType | null {
  return value instanceof z.ZodType ? value : null;
}

/** Every property name anywhere in a JSON Schema. */
function propertyNamesOf(node: unknown, names: Set<string> = new Set()): Set<string> {
  if (Array.isArray(node)) {
    node.forEach((item) => propertyNamesOf(item, names));
    return names;
  }
  if (typeof node !== 'object' || node === null) {
    return names;
  }
  const entries: [string, unknown][] = Object.entries(node);
  for (const [key, value] of entries) {
    if (key === 'properties' && typeof value === 'object' && value !== null) {
      Object.keys(value).forEach((name) => names.add(name));
    }
    propertyNamesOf(value, names);
  }
  return names;
}

/** Every object schema anywhere in a JSON Schema, with its `additionalProperties`. */
function objectSchemasOf(
  node: unknown,
  found: Record<string, unknown>[] = [],
): Record<string, unknown>[] {
  if (Array.isArray(node)) {
    node.forEach((item) => objectSchemasOf(item, found));
    return found;
  }
  if (typeof node !== 'object' || node === null) {
    return found;
  }
  const record: Record<string, unknown> = { ...node };
  if (record.type === 'object' && record.properties !== undefined) {
    found.push(record);
  }
  Object.values(record).forEach((value) => objectSchemasOf(value, found));
  return found;
}

/** The field names a route's success and error answers can carry. */
function answeredFieldsOf(route: RegisteredRoute): Set<string> {
  const responses = responseSchemasOf(route);
  const names = new Set<string>();
  for (const response of responses) {
    const schema = asZodSchema(response);
    if (schema !== null) {
      propertyNamesOf(z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }), names);
    }
  }
  return names;
}

describe('every route’s schemas', () => {
  it('are Zod schemas, so they validate and serialise the same way', () => {
    const notZod = testApp.app.registeredRoutes.flatMap((route) => {
      const parts = [
        route.schema?.body,
        route.schema?.querystring,
        route.schema?.params,
        ...responseSchemasOf(route),
      ];
      return parts.some((part) => part !== undefined && asZodSchema(part) === null)
        ? [routeName(route)]
        : [];
    });
    expect(notZod).toEqual([]);
  });

  it('refuse unknown keys in every request body, at every level (kyp/backend/security.md section 1)', () => {
    const loose = testApp.app.registeredRoutes.flatMap((route) => {
      const body = asZodSchema(route.schema?.body);
      if (body === null) {
        return [];
      }
      const objects = objectSchemasOf(
        z.toJSONSchema(body, { io: 'input', unrepresentable: 'any' }),
      );
      return objects.some((object) => object.additionalProperties !== false)
        ? [routeName(route)]
        : [];
    });
    expect(loose.filter((name) => !LOOSE_BODY_ALLOWED.has(name))).toEqual([]);
  });

  it('declare a response schema on every public read, so nothing unnamed is answered', () => {
    const undeclared = testApp.app.registeredRoutes
      .filter((route) => isPublicRoute(route) && route.method === 'GET')
      .filter((route) => responseSchemasOf(route).length === 0)
      .map(routeName);
    expect(undeclared).toEqual([]);
  });
});

describe('what a response may carry', () => {
  it('is never a secret, a hash, a storage key or a raw address, on any route', () => {
    const leaks = testApp.app.registeredRoutes.flatMap((route) =>
      [...answeredFieldsOf(route)]
        .filter((name) => NEVER_ANSWERED.some((pattern) => pattern.test(name)))
        .map((name) => `${routeName(route)} ${name}`)
        .filter((leak) => !SECRET_ALLOWED.has(leak)),
    );
    expect(leaks).toEqual([]);
  });

  it('is never an admin-only field on a public route', () => {
    const leaks = testApp.app.registeredRoutes
      .filter(isPublicRoute)
      .flatMap((route) =>
        [...answeredFieldsOf(route)]
          .filter((name) => ADMIN_ONLY.has(name))
          .map((name) => `${routeName(route)} ${name}`),
      );
    expect(leaks).toEqual([]);
  });

  it('is a database id on a public route only where the contract needs it', () => {
    const unexpected = testApp.app.registeredRoutes
      .filter(isPublicRoute)
      .filter((route) => answeredFieldsOf(route).has('id'))
      .map(routeName)
      .filter((name) => !PUBLIC_ID_ALLOWED.has(name));
    expect(unexpected).toEqual([]);
  });

  it('finds the fields it checks (the walk reads nested schemas)', () => {
    const gamePage = testApp.app.registeredRoutes.find(
      (route) => routeName(route) === 'GET /v1/games/:slug',
    );
    expect(gamePage).toBeDefined();
    const fields = gamePage === undefined ? new Set<string>() : answeredFieldsOf(gamePage);
    expect([...fields]).toEqual(expect.arrayContaining(['slug', 'gameKey', 'url', 'question']));
  });
});
