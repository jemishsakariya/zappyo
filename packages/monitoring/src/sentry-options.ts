/**
 * The Sentry options every app shares (decision 0031 section 5, BE-0040): errors only, nothing collected
 * that the scrubber would have to remove, and the scrubber as the last step before sending.
 *
 * Sentry 11 replaced `sendDefaultPii` with `dataCollection`, whose defaults collect user details, cookies,
 * headers, query strings and bodies. Every key is set here, and `satisfies ExhaustiveDataCollection` makes
 * the build fail when an SDK update adds a new kind of data, so each new kind is decided on before it can be
 * collected.
 */
import type { ExhaustiveDataCollection, Options } from '@sentry/core';

import { ALLOWED_HEADERS, scrubEvent } from './scrub.js';

/** What every app gives to start error tracking. */
export interface MonitoringSettings {
  /** The project's DSN. `null`: error tracking is off and nothing is ever sent (the default). */
  readonly dsn: string | null;
  /** `production`, `staging`, `development` or `test`: Sentry's environment. */
  readonly environment: string;
  /** The image's commit, so an error points at the code that ran. `null` when unknown (local runs). */
  readonly release: string | null;
  /** `api`, `worker`, `web` or `admin`: added to every event as the `service` tag (`monitorOverScope`). */
  readonly service: string;
}

/** Nothing about people, requests or local variables is collected; the source lines around a frame are. */
export const NO_PERSONAL_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: [...ALLOWED_HEADERS] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies ExhaustiveDataCollection;

/** The options both SDKs take, for one app with error tracking on. */
export type SharedClientOptions = Pick<
  Options,
  | 'dsn'
  | 'environment'
  | 'release'
  | 'dataCollection'
  | 'beforeSend'
  | 'beforeBreadcrumb'
  | 'maxBreadcrumbs'
  | 'sendClientReports'
>;

/**
 * The shared options for an app whose DSN is set. No `tracesSampleRate` and no tracing integration, so
 * tracing is off and no span or performance data is ever made; no breadcrumbs.
 */
export function sharedClientOptions(
  settings: MonitoringSettings & { readonly dsn: string },
): SharedClientOptions {
  return {
    dsn: settings.dsn,
    environment: settings.environment,
    ...(settings.release === null ? {} : { release: settings.release }),
    dataCollection: NO_PERSONAL_DATA_COLLECTION,
    beforeSend: scrubEvent,
    beforeBreadcrumb: () => null,
    maxBreadcrumbs: 0,
    // Client reports only count dropped events; there is nothing to learn from them here.
    sendClientReports: false,
  };
}
