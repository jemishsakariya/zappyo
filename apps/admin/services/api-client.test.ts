import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';

import { sampleSession } from '@/test/sample-session';

import { createApiClient, queryString, type WriteMethod } from './api-client';
import { ApiError, isApiError } from './api-error';

type Call = { url: string; init: RequestInit };

const SESSION = sampleSession({ csrfToken: 'fresh-token' });

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function errorBody(code: string, message = 'Plain message', details?: unknown): unknown {
  return { error: { code, message, requestId: 'req-123', ...(details ? { details } : {}) } };
}

/** A client whose fetch answers with `answer` (the session route has its own answer) and records calls. */
function clientWith(answer: (call: Call) => Response, sessionAnswer?: () => Response) {
  const calls: Call[] = [];
  const fetchStub = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: input instanceof Request ? input.url : input.toString(), init };
    calls.push(call);
    if (call.url.endsWith('/auth/session') && sessionAnswer !== undefined) {
      return Promise.resolve(sessionAnswer());
    }
    return Promise.resolve(answer(call));
  });
  const client = createApiClient({ baseUrl: '/api/v1/admin', fetch: fetchStub });
  return { client, calls, fetchStub };
}

function headersOf(call: Call | undefined): Record<string, string> {
  const headers = call?.init.headers;
  return headers !== undefined && !(headers instanceof Headers) && !Array.isArray(headers)
    ? headers
    : {};
}

const Item = z.object({ id: z.string(), name: z.string() });

describe('the CSRF header', () => {
  it('is sent on POST, PATCH, PUT and DELETE only', async () => {
    const { client, calls } = clientWith(() => json(200, { data: { id: '1', name: 'x' } }));
    client.setCsrfToken('token-1');

    await client.get('/things/1', Item);
    expect(headersOf(calls.at(-1))['x-csrf-token']).toBeUndefined();

    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE'] satisfies WriteMethod[]) {
      await client.send(method, '/things/1', Item, { body: { name: 'x' } });
      expect(calls.at(-1)?.init.method).toBe(method);
      expect(headersOf(calls.at(-1))['x-csrf-token']).toBe('token-1');
    }
  });

  it('is read from the session first when the client has none yet', async () => {
    const { client, calls } = clientWith(
      () => new Response(null, { status: 204 }),
      () => json(200, { data: SESSION }),
    );
    await client.sendWithoutData('POST', '/auth/logout');
    expect(calls.map((call) => call.url)).toEqual([
      '/api/v1/admin/auth/session',
      '/api/v1/admin/auth/logout',
    ]);
    expect(headersOf(calls[1])['x-csrf-token']).toBe('fresh-token');
  });

  it('after CSRF_FAILED, fetches a fresh token once and does not retry the change', async () => {
    const { client, calls } = clientWith(
      () => json(403, errorBody('CSRF_FAILED')),
      () => json(200, { data: SESSION }),
    );
    client.setCsrfToken('stale-token');
    await expect(client.sendWithoutData('POST', '/things')).rejects.toMatchObject({
      code: 'CSRF_FAILED',
    });
    expect(calls.map((call) => call.url)).toEqual([
      '/api/v1/admin/things',
      '/api/v1/admin/auth/session',
    ]);

    await client.sendWithoutData('POST', '/things').catch(() => undefined);
    expect(headersOf(calls[2])['x-csrf-token']).toBe('fresh-token');
  });
});

describe('successful answers', () => {
  it('unwraps { data } for one item and calls the same origin with cookies', async () => {
    const { client, calls } = clientWith(() => json(200, { data: { id: '1', name: 'Ada' } }));
    await expect(client.get('/things/1', Item, { query: { expand: 'roles' } })).resolves.toEqual({
      id: '1',
      name: 'Ada',
    });
    expect(calls[0]?.url).toBe('/api/v1/admin/things/1?expand=roles');
    expect(calls[0]?.init.credentials).toBe('same-origin');
  });

  it('returns { data, meta } for a list', async () => {
    const meta = { page: 2, pageSize: 24, total: 30, totalPages: 2 };
    const { client } = clientWith(() => json(200, { data: [{ id: '1', name: 'Ada' }], meta }));
    await expect(client.list('/things', Item, { query: { page: 2 } })).resolves.toEqual({
      data: [{ id: '1', name: 'Ada' }],
      meta,
    });
  });

  it('sends the body as JSON and returns the data of a change', async () => {
    const { client, calls } = clientWith(() => json(201, { data: { id: '2', name: 'Bo' } }));
    client.setCsrfToken('t');
    await expect(client.send('POST', '/things', Item, { body: { name: 'Bo' } })).resolves.toEqual({
      id: '2',
      name: 'Bo',
    });
    expect(calls[0]?.init.body).toBe('{"name":"Bo"}');
    expect(headersOf(calls[0])['content-type']).toBe('application/json');
  });

  it('accepts 204 with no body', async () => {
    const { client } = clientWith(() => new Response(null, { status: 204 }));
    client.setCsrfToken('t');
    await expect(client.sendWithoutData('DELETE', '/things/1')).resolves.toBeUndefined();
  });
});

describe('error answers', () => {
  it.each([
    [400, 'VALIDATION_ERROR', [{ path: 'email', message: 'Enter an email address.' }]],
    [403, 'FORBIDDEN', undefined],
    [409, 'STALE_UPDATE', undefined],
    [422, 'LAST_SUPER_ADMIN', undefined],
    [500, 'INTERNAL_ERROR', undefined],
  ])(
    'turns %i %s into an ApiError with the code, details and request id',
    async (status, code, details) => {
      const { client } = clientWith(() => json(status, errorBody(code, 'Plain message', details)));
      const error: unknown = await client.get('/things/1', Item).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({
        status,
        code,
        message: 'Plain message',
        requestId: 'req-123',
        details,
      });
    },
  );

  it('reads Retry-After on 429', async () => {
    const { client } = clientWith(() =>
      json(429, errorBody('RATE_LIMITED'), { 'retry-after': '120' }),
    );
    await expect(client.get('/things', Item)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 120,
    });
  });

  it('signals 401 UNAUTHENTICATED to every listener until it stops listening', async () => {
    const { client } = clientWith(() => json(401, errorBody('UNAUTHENTICATED')));
    const listener = vi.fn();
    const stop = client.onUnauthenticated(listener);
    await expect(client.get('/things', Item)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0]).toBeInstanceOf(ApiError);

    stop();
    await client.get('/things', Item).catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('signals a change refused with 403 FORBIDDEN once, until it stops listening', async () => {
    const { client, calls } = clientWith(() => json(403, errorBody('FORBIDDEN')));
    client.setCsrfToken('token-1');
    const listener = vi.fn();
    const stop = client.onForbidden(listener);

    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE'] satisfies WriteMethod[]) {
      await expect(client.sendWithoutData(method, '/things/1')).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    }
    await client.send('PATCH', '/things/1', Item, { body: { name: 'x' } }).catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(5);
    expect(listener.mock.calls[0]?.[0]).toBeInstanceOf(ApiError);
    // Told, never retried: one request for each change.
    expect(calls).toHaveLength(5);

    stop();
    await client.sendWithoutData('POST', '/things').catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it('does not signal a refused read, a CSRF_FAILED or another refusal as FORBIDDEN', async () => {
    let answer = (): Response => json(403, errorBody('FORBIDDEN'));
    const { client } = clientWith(
      () => answer(),
      () => json(200, { data: SESSION }),
    );
    client.setCsrfToken('token-1');
    const listener = vi.fn();
    client.onForbidden(listener);

    await expect(client.get('/things/1', Item)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await client.list('/things', Item).catch(() => undefined);

    answer = () => json(403, errorBody('CSRF_FAILED'));
    await expect(client.sendWithoutData('POST', '/things')).rejects.toMatchObject({
      code: 'CSRF_FAILED',
    });

    answer = () => json(404, errorBody('NOT_FOUND'));
    await client.sendWithoutData('DELETE', '/things/1').catch(() => undefined);

    // Editing a role with a permission the editor lacks: the form shows this rule itself.
    answer = () =>
      json(
        403,
        errorBody('FORBIDDEN', 'You can only give or take away permissions you hold yourself.', {
          missingPermissions: ['ads.manage'],
        }),
      );
    await expect(client.sendWithoutData('PATCH', '/admin/roles/r1')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not signal a wrong password, which is also a 401', async () => {
    const { client } = clientWith(() => json(401, errorBody('INVALID_CREDENTIALS')));
    const listener = vi.fn();
    client.onUnauthenticated(listener);
    await client.sendWithoutData('POST', '/auth/login').catch(() => undefined);
    expect(listener).not.toHaveBeenCalled();
  });

  it('gives a safe ApiError for a body that is not JSON, with the request id header', async () => {
    const { client } = clientWith(
      () =>
        new Response('<html><body>Bad gateway</body></html>', {
          status: 502,
          headers: { 'content-type': 'text/html', 'x-request-id': 'proxy-9' },
        }),
    );
    const error: unknown = await client.get('/things', Item).catch((caught: unknown) => caught);
    expect(isApiError(error, 'UNEXPECTED_RESPONSE')).toBe(true);
    expect(error).toMatchObject({ status: 502, requestId: 'proxy-9' });
    expect(error instanceof Error ? error.message : '').not.toContain('html');
  });

  it('refuses a success answer that does not match the shared schema', async () => {
    const { client } = clientWith(() => json(200, { data: { id: 1 } }));
    await expect(client.get('/things/1', Item)).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('turns a network failure into NETWORK_ERROR', async () => {
    const client = createApiClient({
      baseUrl: '/api/v1/admin',
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    await expect(client.get('/things', Item)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    });
  });
});

describe('queryString', () => {
  it('leaves out empty values, repeats arrays and encodes text', () => {
    expect(queryString(undefined)).toBe('');
    expect(queryString({ a: null, b: undefined })).toBe('');
    expect(queryString({ q: 'car racing', page: 2, ids: ['x', 'y'], on: true })).toBe(
      '?q=car+racing&page=2&ids=x&ids=y&on=true',
    );
  });
});

describe('after the session has ended', () => {
  it('sends nothing more except signing in again, until the session resumes', async () => {
    let status = 401;
    const { client, fetchStub } = clientWith((call) =>
      status === 401 && !call.url.includes('/auth/')
        ? json(401, errorBody('UNAUTHENTICATED'))
        : json(200, { data: { id: '1', name: 'x' } }),
    );
    const listener = vi.fn();
    client.onUnauthenticated(listener);
    await expect(client.get('/things', Item)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const callsAfterFirst = fetchStub.mock.calls.length;

    // Several requests at once: none reaches the API, the signal is not repeated.
    const blocked = await Promise.allSettled([
      client.get('/things', Item),
      client.list('/things', Item),
      client.send('POST', '/things', Item),
    ]);
    expect(blocked.map((result) => result.status)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(fetchStub.mock.calls.length).toBe(callsAfterFirst);
    expect(listener).toHaveBeenCalledTimes(1);

    // Signing in again still goes out.
    await client.send('POST', '/auth/login', Item, { body: {} });
    expect(fetchStub.mock.calls.length).toBeGreaterThan(callsAfterFirst);

    status = 200;
    client.resumeSession();
    await expect(client.get('/things', Item)).resolves.toEqual({ id: '1', name: 'x' });
  });
});

describe('activity', () => {
  it('is signalled for every answer while the session is alive, but not for a 401', async () => {
    let answer = json(200, { data: { id: '1', name: 'x' } });
    const { client } = clientWith(() => answer);
    const listener = vi.fn();
    const stop = client.onActivity(listener);

    await client.get('/things/1', Item);
    expect(listener).toHaveBeenCalledTimes(1);

    answer = json(404, errorBody('NOT_FOUND'));
    await client.get('/things/2', Item).catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(2);

    answer = json(401, errorBody('UNAUTHENTICATED'));
    await client.get('/things/3', Item).catch(() => undefined);
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    client.resumeSession();
    answer = json(200, { data: { id: '1', name: 'x' } });
    await client.get('/things/1', Item);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
