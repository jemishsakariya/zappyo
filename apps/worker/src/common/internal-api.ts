/**
 * The worker's calls to the API's `/internal/*` routes (decision BE-0010). Work that must follow the API's
 * own rules, such as publishing a scheduled game, is done by the API; the worker only starts it on time.
 * Each call sends `API_INTERNAL_SECRET` and stops at its timeout or when the job is stopped.
 */
import {
  dataOf,
  INTERNAL_PUBLISH_SCHEDULED_PATH,
  ScheduledPublishResultSchema,
  type ScheduledPublishResult,
} from '@zappyo/validation';

export interface InternalApi {
  /** Asks the API to publish the scheduled games whose time has come. */
  publishScheduled(signal: AbortSignal): Promise<ScheduledPublishResult>;
}

export interface InternalApiOptions {
  /** `API_INTERNAL_URL`, for example `http://localhost:4000`. */
  baseUrl: string;
  /** `API_INTERNAL_SECRET`. */
  secret: string;
  timeoutMs?: number;
}

/** The API could not be reached or did not answer as expected; the job is retried. */
export class InternalApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InternalApiError';
  }
}

const DEFAULT_TIMEOUT_MS = 60_000;
const ScheduledPublishBody = dataOf(ScheduledPublishResultSchema);

export function createInternalApi({
  baseUrl,
  secret,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: InternalApiOptions): InternalApi {
  return {
    async publishScheduled(signal) {
      const url = new URL(INTERNAL_PUBLISH_SCHEDULED_PATH, baseUrl);
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'x-internal-secret': secret },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
      });
      if (!response.ok) {
        throw new InternalApiError(
          `The API answered ${String(response.status)} to ${INTERNAL_PUBLISH_SCHEDULED_PATH}.`,
        );
      }
      const body = ScheduledPublishBody.safeParse(await response.json());
      if (!body.success) {
        throw new InternalApiError(
          `The API's answer to ${INTERNAL_PUBLISH_SCHEDULED_PATH} has an unexpected shape.`,
        );
      }
      return body.data.data;
    },
  };
}
