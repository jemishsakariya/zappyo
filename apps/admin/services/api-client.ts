import {
  AdminCurrentSessionSchema,
  PaginationMetaSchema,
  type PaginationMeta,
} from '@zappyo/validation';
import { z } from 'zod';

import {
  apiErrorFromResponse,
  networkError,
  unexpectedResponseError,
  type ApiError,
} from './api-error';

/*
 * The one way the admin panel talks to the API (kyp/adminpanel/conventions.md section 1):
 * same origin, cookies included, `X-CSRF-Token` on every change, `{ data, meta }` unwrapped and checked
 * against the shared schema, failures thrown as `ApiError`, and a signal when the session has ended.
 */

/** Every admin route lives under this path on the admin origin. */
export const ADMIN_API_BASE = '/api/v1/admin';

/** The methods that change something; each sends the CSRF token. */
export type WriteMethod = 'POST' | 'PATCH' | 'PUT' | 'DELETE';

type Method = 'GET' | WriteMethod;

type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[];

/** Query string parameters. `null`, `undefined` and empty arrays are left out. */
export type Query = Readonly<Record<string, QueryValue>>;

export type RequestOptions = {
  query?: Query;
  signal?: AbortSignal;
};

export type SendOptions = RequestOptions & {
  /** Sent as JSON. */
  body?: unknown;
};

/** One page of a list: the items and the pagination numbers. */
export type ListResult<Item> = {
  data: Item[];
  meta: PaginationMeta;
};

export type UnauthenticatedListener = (error: ApiError) => void;

export type ApiClientOptions = {
  /** Where requests go: `/api/v1/admin` in the browser. */
  baseUrl: string;
  /** Defaults to the global `fetch`; tests pass a stub. */
  fetch?: typeof fetch;
};

export interface ApiClient {
  /** `GET` one resource: returns its `data`. */
  get<Schema extends z.ZodType>(
    path: string,
    itemSchema: Schema,
    options?: RequestOptions,
  ): Promise<z.infer<Schema>>;
  /** `GET` a page of a list: returns `{ data, meta }`. */
  list<Schema extends z.ZodType>(
    path: string,
    itemSchema: Schema,
    options?: RequestOptions,
  ): Promise<ListResult<z.infer<Schema>>>;
  /** A `POST`, `PATCH`, `PUT` or `DELETE` whose answer is `{ data }`: returns the `data`. */
  send<Schema extends z.ZodType>(
    method: WriteMethod,
    path: string,
    itemSchema: Schema,
    options?: SendOptions,
  ): Promise<z.infer<Schema>>;
  /** A `POST`, `PATCH`, `PUT` or `DELETE` whose answer has no body we need (usually `204`). */
  sendWithoutData(method: WriteMethod, path: string, options?: SendOptions): Promise<void>;
  /** Sets the session's CSRF token, given with the session data (the session provider calls this). */
  setCsrfToken(token: string | null): void;
  /** Reads a fresh CSRF token: after sign-in starts a new session. */
  refreshCsrfToken(): Promise<void>;
  /** Called on every `401 UNAUTHENTICATED`: the session has ended. Returns a function that stops it. */
  onUnauthenticated(listener: UnauthenticatedListener): () => void;
}

/** Builds `?a=1&b=x&b=y` from a query object. */
export function queryString(query: Query | undefined): string {
  if (query === undefined) {
    return '';
  }
  const parameters = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === null || value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        parameters.append(name, String(item));
      }
    } else {
      parameters.append(name, String(value));
    }
  }
  const text = parameters.toString();
  return text === '' ? '' : `?${text}`;
}

const DataEnvelopeSchema = z.object({ data: z.unknown() });
const ListEnvelopeSchema = z.object({ data: z.array(z.unknown()), meta: PaginationMetaSchema });

/** Creates a client. The admin panel uses the one `apiClient` below; tests create their own. */
export function createApiClient({ baseUrl, fetch: fetchImpl }: ApiClientOptions): ApiClient {
  let csrfToken: string | null = null;
  const unauthenticatedListeners = new Set<UnauthenticatedListener>();

  async function request(method: Method, path: string, options: SendOptions): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    if (method !== 'GET') {
      csrfToken ??= await fetchCsrfToken();
      if (csrfToken !== null) {
        headers['x-csrf-token'] = csrfToken;
      }
    }
    try {
      return await (fetchImpl ?? fetch)(`${baseUrl}${path}${queryString(options.query)}`, {
        method,
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw error;
      }
      throw networkError();
    }
  }

  /** Reads the session's CSRF token. `null` when there is no session (sign-in screens). */
  async function fetchCsrfToken(): Promise<string | null> {
    try {
      const response = await (fetchImpl ?? fetch)(`${baseUrl}/auth/session`, {
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) {
        return null;
      }
      const parsed = z.object({ data: AdminCurrentSessionSchema }).safeParse(await response.json());
      return parsed.success ? parsed.data.data.csrfToken : null;
    } catch {
      return null;
    }
  }

  /** Throws the `ApiError` for a failed response, after the side effects some codes need. */
  async function fail(response: Response): Promise<never> {
    const error = await apiErrorFromResponse(response);
    if (error.code === 'UNAUTHENTICATED') {
      csrfToken = null;
      for (const listener of unauthenticatedListeners) {
        listener(error);
      }
    }
    if (error.code === 'CSRF_FAILED') {
      // Fetch a fresh token once, so the user's next try works. The failed change is never retried
      // silently (kyp/adminpanel/security.md section 6).
      csrfToken = await fetchCsrfToken();
    }
    throw error;
  }

  /** Reads the JSON body and checks it; an answer of the wrong shape is a safe `UNEXPECTED_RESPONSE`. */
  async function parse<Schema extends z.ZodType>(
    response: Response,
    schema: Schema,
  ): Promise<z.infer<Schema>> {
    const body: unknown = await response.json().catch(() => {
      throw unexpectedResponseError(response);
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw unexpectedResponseError(response);
    }
    return parsed.data;
  }

  /** `{ data: item }` → the item. */
  async function parseData<Schema extends z.ZodType>(
    response: Response,
    itemSchema: Schema,
  ): Promise<z.infer<Schema>> {
    const envelope = await parse(response, DataEnvelopeSchema);
    const item = itemSchema.safeParse(envelope.data);
    if (!item.success) {
      throw unexpectedResponseError(response);
    }
    return item.data;
  }

  return {
    async get<Schema extends z.ZodType>(
      path: string,
      itemSchema: Schema,
      options: RequestOptions = {},
    ): Promise<z.infer<Schema>> {
      const response = await request('GET', path, options);
      if (!response.ok) {
        return fail(response);
      }
      return parseData(response, itemSchema);
    },

    async list<Schema extends z.ZodType>(
      path: string,
      itemSchema: Schema,
      options: RequestOptions = {},
    ): Promise<ListResult<z.infer<Schema>>> {
      const response = await request('GET', path, options);
      if (!response.ok) {
        return fail(response);
      }
      const envelope = await parse(response, ListEnvelopeSchema);
      const items = z.array(itemSchema).safeParse(envelope.data);
      if (!items.success) {
        throw unexpectedResponseError(response);
      }
      return { data: items.data, meta: envelope.meta };
    },

    async send<Schema extends z.ZodType>(
      method: WriteMethod,
      path: string,
      itemSchema: Schema,
      options: SendOptions = {},
    ): Promise<z.infer<Schema>> {
      const response = await request(method, path, options);
      if (!response.ok) {
        return fail(response);
      }
      return parseData(response, itemSchema);
    },

    async sendWithoutData(
      method: WriteMethod,
      path: string,
      options: SendOptions = {},
    ): Promise<void> {
      const response = await request(method, path, options);
      if (!response.ok) {
        await fail(response);
      }
    },

    setCsrfToken(token: string | null): void {
      csrfToken = token;
    },

    async refreshCsrfToken(): Promise<void> {
      csrfToken = await fetchCsrfToken();
    },

    onUnauthenticated(listener: UnauthenticatedListener): () => void {
      unauthenticatedListeners.add(listener);
      return () => {
        unauthenticatedListeners.delete(listener);
      };
    },
  };
}

/** The admin panel's API client. Browser code only. */
export const apiClient = createApiClient({ baseUrl: ADMIN_API_BASE });
