/**
 * P8-BE-07: a query that runs past the statement timeout is cancelled by PostgreSQL, and the request
 * ends in a clean `503 SERVICE_UNAVAILABLE`, not a 500 or a request that hangs.
 */
import { createDatabaseClient, type DatabaseClient } from '@zappyo/database';
import { ErrorBodySchema } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();
const STATEMENT_TIMEOUT_MS = 200;

let impatientDatabase: DatabaseClient;
let testApp: TestApp;

beforeAll(async () => {
  impatientDatabase = createDatabaseClient({
    url: database.url,
    poolMax: 2,
    statementTimeoutMs: STATEMENT_TIMEOUT_MS,
  });
  testApp = await buildTestApp({ database: impatientDatabase });
  // A route that runs one slow query, added for this test only.
  testApp.app.get('/test/slow-query', async () => {
    await impatientDatabase.$queryRaw`SELECT pg_sleep(2)`;
    return { finished: true };
  });
});

afterAll(async () => {
  await testApp.close();
  await impatientDatabase.$disconnect();
});

describe('a query past the statement timeout', () => {
  it('is cancelled and answers a clean 503 with Retry-After', async () => {
    const startedAt = performance.now();

    const response = await testApp.app.inject({ method: 'GET', url: '/test/slow-query' });

    const elapsedMs = performance.now() - startedAt;
    expect(response.statusCode).toBe(503);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(response.headers['retry-after']).toBe('5');
    expect(response.body).not.toContain('pg_sleep');
    expect(response.body).not.toContain('statement timeout');
    // PostgreSQL stopped it at the timeout, long before the 2 seconds the query asked for.
    expect(elapsedMs).toBeLessThan(1_500);
    const failure = testApp.logLines.find((line) => line.msg === 'request failed');
    expect(failure).toMatchObject({ level: 'warn', code: 'SERVICE_UNAVAILABLE' });
  });

  it('cancels a real route’s query waiting on a locked table the same way', async () => {
    // Another connection holds the table, so the route's read waits until the timeout cancels it. The
    // request is sent only once the lock is held: sent earlier, on a busy machine, it could read first.
    let lockHeld: () => void = () => undefined;
    const locked = new Promise<void>((resolve) => {
      lockHeld = resolve;
    });
    const holding = database.client.$transaction(async (transaction) => {
      await transaction.$executeRaw`LOCK TABLE categories IN ACCESS EXCLUSIVE MODE`;
      lockHeld();
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    });
    await locked;

    const response = await testApp.app.inject({ method: 'GET', url: '/v1/categories' });

    await holding;
    expect(response.statusCode).toBe(503);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});
