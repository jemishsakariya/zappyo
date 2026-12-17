/**
 * The error-tracking variables every app reads (decision 0031 section 5): `SENTRY_DSN`,
 * `SENTRY_ENVIRONMENT` and `SENTRY_RELEASE`. Each app's config module passes its environment here and
 * reports the problems with its own, the way `checkStorageConfig` works. No DSN: error tracking is off.
 */
import { isSentryDsn } from './dsn.js';
import type { MonitoringSettings } from './sentry-options.js';

/** Every variable this package reads. */
export const MONITORING_ENV_NAMES = ['SENTRY_DSN', 'SENTRY_ENVIRONMENT', 'SENTRY_RELEASE'] as const;

/** The settings an app reads; it adds its own `service` name. */
export type MonitoringConfig = Omit<MonitoringSettings, 'service'>;

export type MonitoringConfigCheck =
  | { success: true; config: MonitoringConfig }
  | { success: false; problems: Array<{ variable: string; message: string }> };

/** Staging and production both run with `NODE_ENV=production`, so the environment is its own variable. */
const ENVIRONMENT_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
/** The image's commit, or any short release name Sentry accepts. */
const RELEASE_PATTERN = /^[\w.@+-]{1,200}$/;

/** An empty value (as in .env.example) counts as not set. */
function valueOf(env: Record<string, string | undefined>, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

/**
 * Check the error-tracking variables. `defaultEnvironment` (the app's `NODE_ENV`) is used when
 * `SENTRY_ENVIRONMENT` is not set. Problems name the variable, never its value.
 */
export function checkMonitoringConfig(
  env: Record<string, string | undefined>,
  defaultEnvironment: string,
): MonitoringConfigCheck {
  const dsn = valueOf(env, 'SENTRY_DSN');
  const environment = valueOf(env, 'SENTRY_ENVIRONMENT');
  const release = valueOf(env, 'SENTRY_RELEASE');
  const problems = [
    ...(dsn === undefined || isSentryDsn(dsn)
      ? []
      : [
          {
            variable: 'SENTRY_DSN',
            message: 'must be a Sentry DSN: https://<key>@<host>/<project id>',
          },
        ]),
    ...(environment === undefined || ENVIRONMENT_PATTERN.test(environment)
      ? []
      : [{ variable: 'SENTRY_ENVIRONMENT', message: 'must be a lowercase name such as staging' }]),
    ...(release === undefined || RELEASE_PATTERN.test(release)
      ? []
      : [{ variable: 'SENTRY_RELEASE', message: 'must be a release name such as the commit' }]),
  ];
  if (problems.length > 0) {
    return { success: false, problems };
  }
  return {
    success: true,
    config: {
      dsn: dsn ?? null,
      environment: environment ?? defaultEnvironment,
      release: release ?? null,
    },
  };
}
