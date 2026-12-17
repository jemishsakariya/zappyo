/**
 * Keeps kyp/runbooks.md honest (P8-BE-13): every API route a runbook names must be a route the app
 * registers. A route is named in backticks, with or without its method: `POST /v1/admin/games/{gameId}/disable`
 * or `/v1/admin/system/queues`, as kyp/backend/api-design.md writes them; a query string is ignored.
 */
import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { documentPathOf } from '#test/helpers/api-design-doc.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';

const RUNBOOKS = new URL('../../../kyp/runbooks.md', import.meta.url);

/** `` `GET /v1/…` `` or `` `/v1/…` `` inside backticks: the optional method and the path. */
const NAMED_ROUTE = /`(?:(GET|POST|PUT|PATCH|DELETE) )?(\/v1\/[^`?\s]*)[^`]*`/g;

interface NamedRoute {
  method: string | undefined;
  path: string;
}

function routesNamedInRunbooks(): NamedRoute[] {
  const text = readFileSync(RUNBOOKS, 'utf8');
  return [...text.matchAll(NAMED_ROUTE)].map(([, method, path = '']) => ({ method, path }));
}

let testApp: TestApp;

beforeAll(async () => {
  testApp = await buildTestApp();
  await testApp.app.ready();
});

afterAll(async () => {
  await testApp.close();
});

describe('the API routes named in kyp/runbooks.md', () => {
  it('names routes at all, so a broken pattern cannot pass by finding none', () => {
    expect(routesNamedInRunbooks().length).toBeGreaterThan(20);
  });

  it('are all registered, with the method the runbook gives', () => {
    const registered = testApp.app.registeredRoutes.map((route) => ({
      method: route.method,
      path: documentPathOf(route.url),
    }));
    const unknown = routesNamedInRunbooks()
      .filter(
        (named) =>
          !registered.some(
            (route) =>
              route.path === named.path &&
              (named.method === undefined || route.method === named.method),
          ),
      )
      .map((named) => `${named.method ?? '(any method)'} ${named.path}`);
    expect(unknown).toEqual([]);
  });
});
