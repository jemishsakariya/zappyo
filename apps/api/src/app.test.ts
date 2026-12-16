import { ErrorBodySchema } from '@zappyo/validation';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';

/** Matches any string. Typed, so the lint rule against `any` values is satisfied. */
const anyText: unknown = expect.any(String);

let testApp: TestApp | undefined;

async function start(environment: Record<string, string> = {}): Promise<TestApp> {
  testApp = await buildTestApp({ environment });
  return testApp;
}

afterEach(async () => {
  await testApp?.close();
  testApp = undefined;
});

describe('the API app', () => {
  it('answers an unknown route with the standard 404 error body', async () => {
    const { app } = await start();

    const response = await app.inject({ method: 'GET', url: '/no/such/route' });

    expect(response.statusCode).toBe(404);
    const body = ErrorBodySchema.parse(response.json());
    expect(body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(body.error.requestId).toBe(response.headers['x-request-id']);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers /health/live with the security headers and a request id', async () => {
    const { app } = await start();

    const response = await app.inject({ method: 'GET', url: '/health/live' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    });
    expect(response.headers['x-request-id']).toMatch(/^req_/);
  });

  it('reuses the request id from a trusted proxy and ignores it from anyone else', async () => {
    const { app } = await start({ API_TRUSTED_PROXIES: '10.0.0.0/8' });
    const headers = { 'x-request-id': 'from-proxy-123' };

    const fromProxy = await app.inject({ url: '/health/live', headers, remoteAddress: '10.0.0.7' });
    const fromStranger = await app.inject({
      url: '/health/live',
      headers,
      remoteAddress: '198.51.100.4',
    });

    expect(fromProxy.headers['x-request-id']).toBe('from-proxy-123');
    expect(fromStranger.headers['x-request-id']).not.toBe('from-proxy-123');
  });

  it('writes the same request id on every log line of a request', async () => {
    const { app, logLines } = await start();

    const response = await app.inject({ url: '/health/live' });

    const requestLines = logLines.filter((line) => 'requestId' in line);
    expect(requestLines.length).toBeGreaterThanOrEqual(2);
    expect(new Set(requestLines.map((line) => line.requestId))).toEqual(
      new Set([response.headers['x-request-id']]),
    );
  });

  it('turns a request that fails its schema into VALIDATION_ERROR with details', async () => {
    const { app } = await start();
    app.get('/test/validated', {
      schema: { querystring: z.object({ page: z.coerce.number().int().min(1) }) },
      handler: () => ({}),
    });

    const response = await app.inject({ url: '/test/validated?page=zero' });

    expect(response.statusCode).toBe(400);
    const body = ErrorBodySchema.parse(response.json());
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual([{ path: 'querystring.page', message: anyText }]);
  });

  it('hides an unexpected error behind a generic 500 and logs it', async () => {
    const { app, logLines } = await start();
    app.get('/test/broken', () => {
      throw new Error('database password is hunter2');
    });

    const response = await app.inject({ url: '/test/broken' });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('hunter2');
    expect(logLines.some((line) => line.msg === 'unexpected error')).toBe(true);
  });

  it('refuses a body that is not JSON with a 400 error body', async () => {
    const { app } = await start();
    app.post('/test/json', { schema: { body: z.object({ a: z.string() }) }, handler: () => ({}) });

    const response = await app.inject({
      method: 'POST',
      url: '/test/json',
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });

    expect(response.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('OpenAPI documentation', () => {
  it('lists the routes and their schemas', async () => {
    const { app } = await start();
    await app.ready();

    const document = app.swagger();

    expect(document.paths?.['/health/live']?.get?.summary).toBe('The process is running');
  });

  it('serves Swagger UI outside production', async () => {
    const { app } = await start({ NODE_ENV: 'development' });

    const response = await app.inject({ url: '/docs/json' });

    expect(response.statusCode).toBe(200);
  });

  it('serves no Swagger UI in production', async () => {
    const { app } = await start({
      NODE_ENV: 'production',
      API_WEBSITE_SECRET: 'production-website-secret-0123456789',
      // Production refuses the test mode; Turnstile is never called here (no form is sent).
      BOT_CHECK_MODE: 'turnstile',
      BOT_CHECK_SECRET_KEY: '1x0000000000000000000000000000000AA',
    });

    const page = await app.inject({ url: '/docs' });
    const json = await app.inject({ url: '/docs/json' });

    expect(page.statusCode).toBe(404);
    expect(json.statusCode).toBe(404);
  });
});
