/**
 * A very small client for the Garage admin API, version 2 (`/v2/<Operation>`).
 * Only the storage setup uses it: the migrate image in production and `pnpm storage:bootstrap` locally.
 * Apps never call it.
 */

/** The parts of `fetch` this client uses, so tests can pass a fake. */
export type FetchFunction = (url: string, init: RequestInit) => Promise<Response>;

/** An error answer from the Garage admin API, for example `NoSuchBucket` with status 404. */
export class GarageAdminError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(operation: string, status: number, code: string, message: string) {
    super(`Garage ${operation} failed (${status} ${code}): ${message}`);
    this.name = 'GarageAdminError';
    this.status = status;
    this.code = code;
  }
}

export interface GarageAdminClient {
  /** Call one admin operation. A GET when there is no body, a POST otherwise. */
  call(
    operation: string,
    options?: { query?: Record<string, string>; body?: unknown },
  ): Promise<unknown>;
}

interface GarageAdminClientOptions {
  baseUrl: string;
  token: string;
  fetch?: FetchFunction;
}

function readErrorBody(body: unknown): { code: string; message: string } {
  if (typeof body === 'object' && body !== null && 'code' in body && 'message' in body) {
    return { code: String(body.code), message: String(body.message) };
  }
  return { code: 'Unknown', message: 'no error details in the response' };
}

export function createGarageAdminClient({
  baseUrl,
  token,
  fetch: fetchFunction = fetch,
}: GarageAdminClientOptions): GarageAdminClient {
  return {
    async call(operation, { query, body } = {}) {
      const url = new URL(`/v2/${operation}`, baseUrl);
      for (const [name, value] of Object.entries(query ?? {})) {
        url.searchParams.set(name, value);
      }
      const response = await fetchFunction(url.toString(), {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      const parsed: unknown = text === '' ? null : JSON.parse(text);
      if (!response.ok) {
        const { code, message } = readErrorBody(parsed);
        throw new GarageAdminError(operation, response.status, code, message);
      }
      return parsed;
    },
  };
}
