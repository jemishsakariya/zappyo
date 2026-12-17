import { z } from 'zod';

import { captureError } from '@zappyo/monitoring';

import type { CacheTag } from '@/lib/cache-tags';

import { apiBaseUrl, serverOnlyHeaders } from '#api-base-url';

import {
  ApiContractError,
  ApiForbiddenError,
  ApiNetworkError,
  apiErrorFromResponse,
} from './api-errors';
import { csrfToken, setCsrfToken } from './csrf-token';

/*
 * The only place in the website that calls `fetch` (kyp/frontend/conventions.md section 2). Services call
 * `apiRequest`; components call services.
 *
 * - On the server it reaches the API over the private network (`API_INTERNAL_URL`); in the browser it uses
 *   the same origin, `/api`, which the proxy sends to the API. The bundler picks the right `#api-base-url`
 *   file (package.json `imports`), so the server-only config never reaches a browser bundle.
 * - Every answer is checked with the shared Zod schema.
 * - Errors become the typed errors of `api-errors.ts`.
 * - On the server, a call with `cache` is kept in the Next.js data cache under its tags until
 *   `/internal/revalidate` refreshes them (FE-0012). Without `cache`, nothing is stored.
 */

/** How long a server-side call may wait for the API. */
const SERVER_TIMEOUT_MS = 10_000;

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Keep a server-side answer in the data cache. Ignored in the browser. */
export type CachePolicy = {
  tags: readonly CacheTag[];
  /** The safety time limit, from `CACHE_LIFETIME_SECONDS`. */
  revalidateSeconds: number;
};

export type ApiRequestOptions<Schema extends z.ZodType> = {
  /** The shared schema of the success body. */
  schema: Schema;
  method?: HttpMethod;
  query?: Readonly<Record<string, string | number | undefined>>;
  /** Sent as JSON. */
  body?: unknown;
  cache?: CachePolicy;
  /**
   * The session's CSRF token; sent only with state-changing methods. In the browser the signed-in player's
   * token (`csrf-token.ts`) is sent when this is not given.
   */
  csrfToken?: string;
  /** For requests that create something from a form (submissions, contact messages). */
  idempotencyKey?: string;
  /**
   * Headers of the route's own contract, such as the developer's upload token (`x-submission-token`).
   * Never logged; they cannot replace the headers this client sets itself.
   */
  headers?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
  /**
   * The API's address, instead of the one `#api-base-url` gives. Only for `proxy.ts`, which runs before
   * any page and is not a server component.
   */
  baseUrl?: string;
  /** `text` reads a plain-text answer (`/v1/ads/ads-txt`), checked as a string by the schema. JSON by default. */
  responseType?: 'json' | 'text';
  /**
   * Browser only: the request outlives the page (`fetch` `keepalive`), for the analytics events sent while
   * the visitor leaves (P7-FE-01). Ignored on the server.
   */
  keepalive?: boolean;
};

/** The `fetch` options for one call: Next.js cache settings on the server, headers by method. */
export type BuiltRequest = RequestInit & { next?: { tags: string[]; revalidate: number } };

/** True in the browser, false on the server (also during server rendering of client components). */
export function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/** The full URL for an API path such as `/v1/settings`, with the query string. */
export function buildApiUrl(
  baseUrl: string,
  path: string,
  query?: Readonly<Record<string, string | number | undefined>>,
): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      search.set(name, String(value));
    }
  }
  const queryString = search.toString();
  return `${baseUrl}${path}${queryString === '' ? '' : `?${queryString}`}`;
}

/**
 * Builds the `fetch` options. Pure, so the header and cache rules can be tested alone. `serverHeaders` are
 * the website server's own (`X-Website-Secret`, backend BE-0025), sent only on the server.
 */
export function buildRequest(
  options: Omit<ApiRequestOptions<z.ZodType>, 'schema' | 'query' | 'baseUrl'>,
  onServer: boolean,
  serverHeaders: Readonly<Record<string, string>> = {},
): BuiltRequest {
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers);
  headers.set('accept', options.responseType === 'text' ? 'text/plain' : 'application/json');
  if (onServer) {
    for (const [name, value] of Object.entries(serverHeaders)) {
      headers.set(name, value);
    }
  }
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (STATE_CHANGING_METHODS.has(method)) {
    if (options.csrfToken !== undefined) {
      headers.set('x-csrf-token', options.csrfToken);
    }
    if (options.idempotencyKey !== undefined) {
      headers.set('idempotency-key', options.idempotencyKey);
    }
  }

  const request: BuiltRequest = { method, headers };
  if (options.body !== undefined) {
    request.body = JSON.stringify(options.body);
  }

  if (onServer) {
    request.signal = options.signal ?? AbortSignal.timeout(SERVER_TIMEOUT_MS);
    if (options.cache !== undefined && method === 'GET') {
      request.cache = 'force-cache';
      request.next = {
        tags: [...options.cache.tags],
        revalidate: options.cache.revalidateSeconds,
      };
    } else {
      request.cache = 'no-store';
    }
  } else {
    request.credentials = 'same-origin';
    if (options.signal !== undefined) {
      request.signal = options.signal;
    }
    if (options.keepalive === true) {
      request.keepalive = true;
    }
  }
  return request;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === '') {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

/** Calls the API once and returns the checked success body. Throws a typed error otherwise. */
async function requestOnce<Schema extends z.ZodType>(
  path: string,
  options: ApiRequestOptions<Schema>,
): Promise<z.infer<Schema>> {
  const onServer = !isBrowser();
  const url = buildApiUrl(options.baseUrl ?? apiBaseUrl(), path, options.query);

  let response: Response;
  try {
    response = await fetch(
      url,
      buildRequest(options, onServer, onServer ? serverOnlyHeaders() : undefined),
    );
  } catch (error) {
    throw new ApiNetworkError(path, { cause: error });
  }

  if (!response.ok) {
    throw apiErrorFromResponse(response.status, response.headers, await readJson(response));
  }
  const body = options.responseType === 'text' ? await response.text() : await readJson(response);

  const parsed = options.schema.safeParse(body);
  if (!parsed.success) {
    const contractError = new ApiContractError(
      path,
      response.headers.get('x-request-id'),
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
    // A contract break is our bug, never the visitor's: the error tracker hears of it with the API's request
    // id, so the API's log line can be found (P8-FE-08). The path has no query string.
    captureError(contractError, {
      tags: {
        source: 'api-contract',
        apiPath: path,
        requestId: contractError.requestId ?? 'none',
      },
    });
    throw contractError;
  }
  return parsed.data;
}

const SessionTokenResponseSchema = z.object({
  data: z.object({ csrfToken: z.string().nullable() }),
});

function isCsrfRefusal(error: unknown): boolean {
  return error instanceof ApiForbiddenError && error.code === 'CSRF_FAILED';
}

/**
 * Calls the API and returns the checked success body. Throws a typed error otherwise.
 *
 * In the browser a request that changes something carries the signed-in player's CSRF token
 * (`csrf-token.ts`). If the API refuses the token — a page that never asked who is signed in, or a session
 * that changed in another tab — the token is read again from `GET /v1/auth/session` and the request is
 * sent once more.
 */
export async function apiRequest<Schema extends z.ZodType>(
  path: string,
  options: ApiRequestOptions<Schema>,
): Promise<z.infer<Schema>> {
  const inBrowser = isBrowser();
  const sessionToken = inBrowser ? csrfToken() : null;
  const withToken =
    options.csrfToken === undefined && sessionToken !== null
      ? { ...options, csrfToken: sessionToken }
      : options;
  try {
    return await requestOnce(path, withToken);
  } catch (error) {
    if (!inBrowser || options.csrfToken !== undefined || !isCsrfRefusal(error)) {
      throw error;
    }
    const session = await requestOnce('/v1/auth/session', { schema: SessionTokenResponseSchema });
    setCsrfToken(session.data.csrfToken);
    if (session.data.csrfToken === null || session.data.csrfToken === sessionToken) {
      throw error;
    }
    return requestOnce(path, { ...options, csrfToken: session.data.csrfToken });
  }
}
