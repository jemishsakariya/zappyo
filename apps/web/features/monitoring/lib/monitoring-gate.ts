import type { ConsentState } from '@zappyo/ad-providers';
import type { MonitoringConfig } from '@zappyo/monitoring';

/**
 * Whether this page may load the browser error tracker (FE-0032): only with a DSN, and only once the
 * visitor's consent is settled and allows analytics, the same rule as Google Analytics.
 */
export function isBrowserMonitoringAllowed(
  settings: MonitoringConfig,
  consent: ConsentState,
  isSettled: boolean,
): boolean {
  return settings.dsn !== null && isSettled && consent.analyticsAllowed;
}
