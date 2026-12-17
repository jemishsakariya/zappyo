import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { buildTestApp, TEST_WEB_ORIGIN, type TestApp } from '#test/helpers/build-test-app.js';

import {
  ADMIN_BODY_LIMIT_BYTES,
  bodyLimitFor,
  DEFAULT_BODY_LIMIT_BYTES,
  registerBodyLimits,
  UPLOAD_MANIFEST_BODY_LIMIT_BYTES,
} from './request-limits.js';

const MIB = 1024 * 1024;

/** A JSON body of about `bytes` bytes. */
function bodyOf(bytes: number): string {
  return JSON.stringify({ filler: 'x'.repeat(bytes) });
}

describe('bodyLimitFor', () => {
  it('gives each route group its limit', () => {
    expect(bodyLimitFor('POST', '/v1/contact')).toBe(DEFAULT_BODY_LIMIT_BYTES);
    expect(bodyLimitFor('POST', '/internal/v1/games')).toBe(DEFAULT_BODY_LIMIT_BYTES);
    expect(bodyLimitFor('PATCH', '/v1/admin/blog-posts/:blogPostId')).toBe(ADMIN_BODY_LIMIT_BYTES);
    expect(bodyLimitFor('POST', '/v1/admin/upload-sessions')).toBe(
      UPLOAD_MANIFEST_BODY_LIMIT_BYTES,
    );
    expect(bodyLimitFor('POST', '/v1/admin/upload-sessions/:uploadSessionId/parts')).toBe(
      ADMIN_BODY_LIMIT_BYTES,
    );
  });
});

describe('registerBodyLimits', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function appWithRoutes(): Promise<FastifyInstance> {
    const server = Fastify({ bodyLimit: DEFAULT_BODY_LIMIT_BYTES });
    registerBodyLimits(server);
    server.post('/v1/contact', () => ({ ok: true }));
    server.post('/v1/admin/pages', () => ({ ok: true }));
    server.post('/v1/admin/upload-sessions', () => ({ ok: true }));
    server.post('/v1/analytics/events', { bodyLimit: 64 * 1024 }, () => ({ ok: true }));
    await server.ready();
    return server;
  }

  it.each([
    ['/v1/contact', 0.9 * MIB, 200],
    ['/v1/contact', 1.1 * MIB, 413],
    ['/v1/admin/pages', 3.9 * MIB, 200],
    ['/v1/admin/pages', 4.1 * MIB, 413],
    ['/v1/admin/upload-sessions', 15.9 * MIB, 200],
    ['/v1/admin/upload-sessions', 16.1 * MIB, 413],
    // A route that sets its own limit keeps it.
    ['/v1/analytics/events', 100 * 1024, 413],
  ])('%s with a body of %d bytes answers %d', async (url, bytes, statusCode) => {
    app = await appWithRoutes();

    const response = await app.inject({
      method: 'POST',
      url,
      headers: { 'content-type': 'application/json' },
      payload: bodyOf(Math.floor(bytes)),
    });

    expect(response.statusCode).toBe(statusCode);
  });
});

describe('the app’s request limits', () => {
  let testApp: TestApp | undefined;

  afterEach(async () => {
    await testApp?.close();
    testApp = undefined;
  });

  it('refuses a public body over 1 MiB with PAYLOAD_TOO_LARGE', async () => {
    testApp = await buildTestApp();

    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/verify-email',
      headers: { 'content-type': 'application/json', origin: TEST_WEB_ORIGIN },
      payload: bodyOf(1.1 * MIB),
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('sets the server timeouts', async () => {
    testApp = await buildTestApp();

    expect(testApp.app.initialConfig).toMatchObject({
      bodyLimit: DEFAULT_BODY_LIMIT_BYTES,
      requestTimeout: 30_000,
      connectionTimeout: 120_000,
      keepAliveTimeout: 72_000,
    });
  });
});
