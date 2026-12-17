/**
 * Error tracking for the four apps (decision 0031 section 5, BE-0040): the scrubber every report passes,
 * the shared Sentry options, the `ErrorMonitor` interface the apps report through, and the DSN helpers.
 * This entry imports no SDK at run time, so a browser bundle that only reports through `captureError`
 * stays small. The SDKs are started from `@zappyo/monitoring/node` and `@zappyo/monitoring/browser`.
 */
export {
  checkMonitoringConfig,
  MONITORING_ENV_NAMES,
  type MonitoringConfig,
  type MonitoringConfigCheck,
} from './config.js';
export { ingestOriginOf, isSentryDsn } from './dsn.js';
export {
  activeMonitor,
  captureError,
  DISABLED_MONITOR,
  monitorOverScope,
  setActiveMonitor,
  type ErrorMonitor,
  type NamedEventContext,
  type ReportContext,
  type ReportTags,
} from './monitor.js';
export {
  ALLOWED_HEADERS,
  isSensitiveKey,
  REMOVED,
  scrubEvent,
  scrubHeaders,
  scrubText,
  scrubUrl,
  scrubValue,
  SENSITIVE_KEY_PARTS,
} from './scrub.js';
export {
  NO_PERSONAL_DATA_COLLECTION,
  sharedClientOptions,
  type MonitoringSettings,
  type SharedClientOptions,
} from './sentry-options.js';
