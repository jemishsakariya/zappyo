import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiBaseUrl } from './api-base-url';
import { apiRequest, buildApiUrl, buildRequest } from './api-client';
import {
  ApiContractError,
  ApiNetworkError,
  ApiNotFoundError,
  ApiRateLimitedError,
  ApiServerError,
  ApiUnauthenticatedError,
  ApiUnavailableError,
} from './api-errors';

/* These tests run in jsdom, so the client takes its browser branch. api-client.server.test.ts covers the server. */

const ItemSchema = z.object({ data: z.object({ id: z.string() }) });

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function errorBody(code: string, requestId: string): unknown {
  return { error: { code, message: 'Something is wrong.', requestId } };
}

function mockFetch(response: Response | Error): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest in the browser', () => {
  it('uses /api as the base URL', async () => {
    expect(apiBaseUrl()).toBe('/api');
    const fetchMock = mockFetch(jsonResponse(200, { data: { id: 'a' } }));
    await apiRequest('/v1/things/a', { schema: ItemSchema, query: { page: 2, q: undefined } });
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/things/a?page=2', expect.anything());
  });

  it('returns the parsed body on success', async () => {
    mockFetch(jsonResponse(200, { data: { id: 'a' } }));
    await expect(apiRequest('/v1/things/a', { schema: ItemSchema })).resolves.toEqual({
      data: { id: 'a' },
    });
  });

  it('throws a contract error when the body does not match the schema', async () => {
    mockFetch(jsonResponse(200, { data: { id: 42 } }, { 'x-request-id': 'req_contract' }));
    const failure = apiRequest('/v1/things/a', { schema: ItemSchema });
    await expect(failure).rejects.toBeInstanceOf(ApiContractError);
    await expect(failure).rejects.toMatchObject({
      path: '/v1/things/a',
      requestId: 'req_contract',
      issues: [expect.stringContaining('data.id')],
    });
  });

  it.each([
    [404, 'NOT_FOUND', ApiNotFoundError],
    [401, 'UNAUTHENTICATED', ApiUnauthenticatedError],
    [429, 'RATE_LIMITED', ApiRateLimitedError],
    [500, 'INTERNAL_ERROR', ApiServerError],
    [503, 'MAINTENANCE_MODE', ApiUnavailableError],
  ] as const)(
    'maps %i to its error type and keeps the request id',
    async (status, code, ErrorClass) => {
      mockFetch(jsonResponse(status, errorBody(code, `req_${status}`), { 'retry-after': '30' }));
      const failure = apiRequest('/v1/things/a', { schema: ItemSchema });
      await expect(failure).rejects.toBeInstanceOf(ErrorClass);
      await expect(failure).rejects.toMatchObject({
        status,
        code,
        requestId: `req_${status}`,
        message: 'Something is wrong.',
        retryAfterSeconds: 30,
      });
    },
  );

  it('keeps the header request id when the error page is not an API body', async () => {
    mockFetch(
      new Response('<html>Bad gateway</html>', {
        status: 502,
        headers: { 'x-request-id': 'req_proxy' },
      }),
    );
    const failure = apiRequest('/v1/things/a', { schema: ItemSchema });
    await expect(failure).rejects.toBeInstanceOf(ApiServerError);
    await expect(failure).rejects.toMatchObject({
      status: 502,
      code: null,
      requestId: 'req_proxy',
    });
  });

  it('turns a failed connection into a network error', async () => {
    mockFetch(new TypeError('fetch failed'));
    await expect(apiRequest('/v1/things/a', { schema: ItemSchema })).rejects.toBeInstanceOf(
      ApiNetworkError,
    );
  });
});

describe('buildRequest', () => {
  it('sends the website server’s own headers on the server only', () => {
    const secret = { 'x-website-secret': 's'.repeat(36) };
    const onServer = new Headers(buildRequest({}, true, secret).headers);
    const inBrowser = new Headers(buildRequest({}, false, secret).headers);
    expect(onServer.get('x-website-secret')).toBe('s'.repeat(36));
    expect(inBrowser.has('x-website-secret')).toBe(false);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)(
    'adds the CSRF and idempotency headers on %s',
    (method) => {
      const request = buildRequest(
        { method, csrfToken: 'csrf-1', idempotencyKey: 'key-1', body: { a: 1 } },
        false,
      );
      const headers = new Headers(request.headers);
      expect(headers.get('x-csrf-token')).toBe('csrf-1');
      expect(headers.get('idempotency-key')).toBe('key-1');
      expect(headers.get('content-type')).toBe('application/json');
      expect(request.body).toBe('{"a":1}');
    },
  );

  it('never adds the CSRF header on GET', () => {
    const request = buildRequest(
      { method: 'GET', csrfToken: 'csrf-1', idempotencyKey: 'key-1' },
      false,
    );
    const headers = new Headers(request.headers);
    expect(headers.has('x-csrf-token')).toBe(false);
    expect(headers.has('idempotency-key')).toBe(false);
  });

  it('caches a GET on the server under its tags', () => {
    const request = buildRequest({ cache: { tags: ['settings'], revalidateSeconds: 3600 } }, true);
    expect(request.cache).toBe('force-cache');
    expect(request.next).toEqual({ tags: ['settings'], revalidate: 3600 });
    expect(request.signal).toBeInstanceOf(AbortSignal);
  });

  it('stores nothing on the server without a cache policy, or for a state change', () => {
    expect(buildRequest({}, true).cache).toBe('no-store');
    const post = buildRequest(
      { method: 'POST', cache: { tags: ['settings'], revalidateSeconds: 60 } },
      true,
    );
    expect(post.cache).toBe('no-store');
    expect(post.next).toBeUndefined();
  });

  it('never sets Next.js cache options in the browser', () => {
    const request = buildRequest({ cache: { tags: ['settings'], revalidateSeconds: 60 } }, false);
    expect(request.cache).toBeUndefined();
    expect(request.next).toBeUndefined();
    expect(request.credentials).toBe('same-origin');
  });
});

describe('buildApiUrl', () => {
  it('leaves out empty query values and encodes the rest', () => {
    expect(buildApiUrl('/api', '/v1/games', { q: 'car racing', page: undefined })).toBe(
      '/api/v1/games?q=car+racing',
    );
    expect(buildApiUrl('http://api:4000', '/v1/settings')).toBe('http://api:4000/v1/settings');
  });
});
