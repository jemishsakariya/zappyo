import type { AnalyticsSwitches } from '@/features/analytics';
import { getPublicSettings } from '@/services/settings.service';

import { getConfig } from './config';
import { googleAnalyticsIdOf } from './google-analytics-csp';
import { logServerWarning } from './server-log';

/*
 * What the root layout tells the page's analytics (P7-FE-01, P7-FE-06; decision 0030): the admins' switch
 * and the maintenance mode from the public settings, the website's own test switch, and the Google
 * Analytics measurement id when it is a real one.
 */

/** The props of `AnalyticsRoot`. */
export interface AnalyticsSettings {
  readonly switches: AnalyticsSwitches;
  readonly googleAnalyticsId: string | null;
  readonly logsDroppedEvents: boolean;
}

/** The analytics settings for this request. When the settings cannot be read, nothing is sent. */
export async function loadAnalyticsSettings(): Promise<AnalyticsSettings> {
  const config = getConfig();
  const fixed = {
    countsAutomatedBrowsers: config.analyticsCountsAutomatedBrowsers,
  };
  const logsDroppedEvents = config.environment === 'development';
  try {
    const settings = await getPublicSettings();
    return {
      switches: {
        ...fixed,
        isCollecting: settings.analyticsCollecting,
        isMaintenance: settings.maintenance.isEnabled,
      },
      googleAnalyticsId: googleAnalyticsIdOf(settings.googleAnalyticsMeasurementId),
      logsDroppedEvents,
    };
  } catch (error) {
    logServerWarning('Could not read the settings; analytics is off for this page', {
      error: String(error),
    });
    return {
      switches: { ...fixed, isCollecting: false, isMaintenance: false },
      googleAnalyticsId: null,
      logsDroppedEvents,
    };
  }
}
