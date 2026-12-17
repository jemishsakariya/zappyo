/**
 * P8-BE-12: a server error is reported to the error tracker once, with its request id and without any
 * secret of the request. The real app and the real Sentry client, with a recording transport in place of
 * Sentry (decision 0031 section 5, BE-0040).
 */
import type { ErrorMonitor } from '@zappyo/monitoring';
import { createNodeMonitor } from '@zappyo/monitoring/node';
import { createRecordingTransport, type RecordingTransport } from '@zappyo/monitoring/testing';
import { ErrorBodySchema } from '@zappyo/validation';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ADMIN_COOKIE, adminWriteHeaders } from '#test/helpers/admin-requests.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import {
  createAdminSession,
  createAdminUser,
  type CreatedAdminSession,
} from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { ConflictError } from './app-errors.js';

const database = useTestDatabase();
const redis = useTestRedis();

const TEST_DSN = 'https://public@sentry.zappyo.test/42';
const FLUSH_TIMEOUT_MS = 2_000;
/** Values that must never reach the error tracker. */
const QUERY_SECRET = 'query-secret-value';
const BODY_SECRET = 'body-secret-value';
const VISITOR_ADDRESS = '203.0.113.77';
const VISITOR_EMAIL = 'visitor@example.com';

let session: CreatedAdminSession;
let testApp: TestApp | undefined;

beforeAll(async () => {
  const admin = await createAdminUser(database.client);
  session = await createAdminSession(database.client, admin.id);
});

afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

async function appReportingTo(
  recording: RecordingTransport | null,
): Promise<{ app: TestApp['app']; logLines: TestApp['logLines']; monitor: ErrorMonitor }> {
  const monitor = createNodeMonitor({
    dsn: recording === null ? null : TEST_DSN,
    environment: 'test',
    release: 'test-release',
    service: 'api',
    ...(recording === null ? {} : { transport: recording.transport }),
  });
  testApp = await buildTestApp({ database: database.client, redis, monitor });
  testApp.app.post('/v1/admin/test/broken', { config: { permission: 'authenticated' } }, () => {
    throw new Error(`database said no for ${VISITOR_EMAIL} from ${VISITOR_ADDRESS}`);
  });
  testApp.app.post('/v1/admin/test/conflict', { config: { permission: 'authenticated' } }, () => {
    throw new ConflictError('SLUG_TAKEN', 'Taken.');
  });
  return { app: testApp.app, logLines: testApp.logLines, monitor };
}

async function postAsAdmin(app: TestApp['app'], url: string) {
  return app.inject({
    method: 'POST',
    url: `${url}?token=${QUERY_SECRET}`,
    headers: {
      ...adminWriteHeaders(session.token),
      authorization: `Bearer ${session.token}`,
      'x-forwarded-for': VISITOR_ADDRESS,
    },
    cookies: { [ADMIN_COOKIE]: session.token },
    payload: { password: BODY_SECRET },
    remoteAddress: VISITOR_ADDRESS,
  });
}

describe('reporting server errors', () => {
  it('reports a server error once, with its request id and none of the request secrets', async () => {
    const recording = createRecordingTransport();
    const { app, monitor } = await appReportingTo(recording);

    const response = await postAsAdmin(app, '/v1/admin/test/broken');
    await monitor.flush(FLUSH_TIMEOUT_MS);

    expect(response.statusCode).toBe(500);
    const requestId = ErrorBodySchema.parse(response.json()).error.requestId;
    expect(recording.events).toHaveLength(1);
    const [event] = recording.events;
    expect(event?.tags).toMatchObject({
      service: 'api',
      requestId,
      method: 'POST',
      route: '/v1/admin/test/broken',
      statusCode: 500,
      code: 'INTERNAL_ERROR',
    });
    expect(event?.release).toBe('test-release');
    expect(event?.environment).toBe('test');
    expect(event?.exception?.values?.[0]?.value).toBe('database said no for [email] from [ip]');
    const everythingSent = recording.rawEnvelopes.join('\n');
    for (const secret of [
      session.token,
      QUERY_SECRET,
      BODY_SECRET,
      VISITOR_ADDRESS,
      VISITOR_EMAIL,
    ]) {
      expect(everythingSent).not.toContain(secret);
    }
  });

  it('does not report an expected error such as a conflict', async () => {
    const recording = createRecordingTransport();
    const { app, monitor } = await appReportingTo(recording);

    const response = await postAsAdmin(app, '/v1/admin/test/conflict');
    await monitor.flush(FLUSH_TIMEOUT_MS);

    expect(response.statusCode).toBe(409);
    expect(recording.events).toEqual([]);
  });

  it('sends nothing without a DSN', async () => {
    const { app, logLines } = await appReportingTo(null);

    const response = await postAsAdmin(app, '/v1/admin/test/broken');

    expect(response.statusCode).toBe(500);
    expect(logLines.some((line) => line.msg === 'unexpected error')).toBe(true);
  });
});
