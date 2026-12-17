/**
 * Whether this page sends analytics events at all (decision 0030 sections 4 and 6). Nothing is sent while
 * the admins have collecting off, while the site is in maintenance (only admins see it then), or from an
 * automated browser (`navigator.webdriver`), unless the website's configuration counts those for its own
 * browser tests (`ANALYTICS_COUNT_AUTOMATED_BROWSERS`).
 */

/** What the server knows: the public settings and the website's configuration. */
export interface AnalyticsSwitches {
  /** `analyticsCollecting` of the public settings. */
  readonly isCollecting: boolean;
  /** `maintenance.isEnabled` of the public settings. */
  readonly isMaintenance: boolean;
  /** `ANALYTICS_COUNT_AUTOMATED_BROWSERS`: tests only. */
  readonly countsAutomatedBrowsers: boolean;
}

/** Whether the browser is driven by automation (WebDriver, Playwright, a headless crawler). */
export function isAutomatedBrowser(browserNavigator: Navigator): boolean {
  return Reflect.get(browserNavigator, 'webdriver') === true;
}

/** Whether events are sent from this page. */
export function shouldSendAnalytics(switches: AnalyticsSwitches, isAutomated: boolean): boolean {
  if (!switches.isCollecting || switches.isMaintenance) {
    return false;
  }
  return !isAutomated || switches.countsAutomatedBrowsers;
}
