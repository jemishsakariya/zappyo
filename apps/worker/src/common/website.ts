/**
 * The worker's call to the website's `POST /internal/revalidate` (kyp/backend/caching.md section 7): it
 * sends the tags to refresh with the shared `REVALIDATE_SECRET`. The contract is in `@zappyo/validation`.
 *
 * - The website could not be reached, timed out or answered `5xx`: `WebsiteUnavailableError`, and the job
 *   is retried (the website may be restarting).
 * - The website refused the call (`4xx`: a wrong secret or an unknown tag): `WebsiteRefusedError`.
 *   Sending it again cannot help, so the job stops and the failure is logged at `error`.
 */
import {
  REVALIDATE_SECRET_HEADER,
  RevalidateResponseSchema,
  type RevalidateResponse,
} from '@zappyo/validation';

export const WEBSITE_REVALIDATE_PATH = '/internal/revalidate';

export interface Website {
  /** Refreshes the tags (at most `REVALIDATE_MAX_TAGS`) and answers with those the website refreshed. */
  revalidate(tags: readonly string[], signal: AbortSignal): Promise<RevalidateResponse>;
}

export interface WebsiteOptions {
  /** `WEB_INTERNAL_URL`, for example `http://localhost:3000`. */
  baseUrl: string;
  /** `REVALIDATE_SECRET`. */
  secret: string;
  timeoutMs?: number;
}

/** Worth trying again later. */
export class WebsiteUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebsiteUnavailableError';
  }
}

/** Not worth trying again: the same call will be refused again. */
export class WebsiteRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebsiteRefusedError';
  }
}

const DEFAULT_TIMEOUT_MS = 15_000;

export function createWebsite({
  baseUrl,
  secret,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: WebsiteOptions): Website {
  return {
    async revalidate(tags, signal) {
      let response: Response;
      try {
        response = await fetch(new URL(WEBSITE_REVALIDATE_PATH, baseUrl), {
          method: 'POST',
          headers: { 'content-type': 'application/json', [REVALIDATE_SECRET_HEADER]: secret },
          body: JSON.stringify({ tags }),
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
        });
      } catch (error) {
        throw new WebsiteUnavailableError(
          `The website could not be reached: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (response.status >= 500) {
        throw new WebsiteUnavailableError(`The website answered ${String(response.status)}.`);
      }
      if (!response.ok) {
        // The error body names the unknown tags; it is short and comes from our own website.
        const detail = (await response.text()).slice(0, 500);
        throw new WebsiteRefusedError(
          `The website refused the refresh (${String(response.status)}): ${detail}`,
        );
      }
      const parsed = RevalidateResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) {
        throw new WebsiteUnavailableError('The website’s answer has an unexpected shape.');
      }
      return parsed.data;
    },
  };
}
