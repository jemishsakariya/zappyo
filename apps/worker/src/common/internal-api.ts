/**
 * The worker's calls to the API's `/internal/*` routes (decision BE-0010). Work that must follow the API's
 * own rules, such as publishing a scheduled game or checking an external game URL, is done by the API; the
 * worker only starts it on time. Each call sends `API_INTERNAL_SECRET` and stops at its timeout or when the
 * job is stopped.
 */
import {
  ExternalRecheckResultSchema,
  INTERNAL_PUBLISH_SCHEDULED_PATH,
  INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH,
  internalExternalCheckPath,
  QueuedExternalChecksSchema,
  ScheduledPublishResultSchema,
  type ExternalRecheckResult,
  type QueuedExternalChecks,
  type ScheduledPublishResult,
} from '@zappyo/validation';
import type { z } from 'zod';

export interface InternalApi {
  /** Asks the API to publish the scheduled games whose time has come. */
  publishScheduled(signal: AbortSignal): Promise<ScheduledPublishResult>;
  /** Asks the API to queue a `check-external-url` job for each published external game. */
  queueExternalChecks(signal: AbortSignal): Promise<QueuedExternalChecks>;
  /** Asks the API to check one external game's URL again and save the result. */
  checkExternalUrl(gameId: string, signal: AbortSignal): Promise<ExternalRecheckResult>;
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

export function createInternalApi({
  baseUrl,
  secret,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: InternalApiOptions): InternalApi {
  /** POSTs to `path` and returns the `data` of the answer, checked with `schema`. */
  async function post<Schema extends z.ZodType>(
    path: string,
    schema: Schema,
    signal: AbortSignal,
  ): Promise<z.infer<Schema>> {
    const response = await fetch(new URL(path, baseUrl), {
      method: 'POST',
      headers: { 'x-internal-secret': secret },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (!response.ok) {
      throw new InternalApiError(`The API answered ${String(response.status)} to ${path}.`);
    }
    const body: unknown = await response.json();
    const data: unknown =
      typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : undefined;
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new InternalApiError(`The API's answer to ${path} has an unexpected shape.`);
    }
    return parsed.data;
  }

  return {
    publishScheduled: (signal) =>
      post(INTERNAL_PUBLISH_SCHEDULED_PATH, ScheduledPublishResultSchema, signal),
    queueExternalChecks: (signal) =>
      post(INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH, QueuedExternalChecksSchema, signal),
    checkExternalUrl: (gameId, signal) =>
      post(internalExternalCheckPath(gameId), ExternalRecheckResultSchema, signal),
  };
}
