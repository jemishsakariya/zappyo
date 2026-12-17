'use client';

import { Suspense, useEffect, type JSX } from 'react';

import { startAnalytics } from '../lib/analytics';
import type { AnalyticsSwitches } from '../lib/analytics-gate';
import { GoogleAnalytics } from './google-analytics';
import { PageViewTracker } from './page-view-tracker';

type AnalyticsRootProps = {
  /** The public settings' switches and the website's configuration, read by the root layout. */
  switches: AnalyticsSwitches;
  /** The checked Google Analytics measurement id, or `null`. */
  googleAnalyticsId: string | null;
  /** Development only: dropped events are written to the console, to find a wrong call. */
  logsDroppedEvents: boolean;
};

/** Writes a dropped event to the browser console (development only). */
function logDroppedEvent(reason: string, detail: unknown): void {
  // eslint-disable-next-line no-console -- development only: shows a wrong `trackEvent` call at once
  console.warn(`Analytics event dropped (${reason})`, detail);
}

/**
 * Analytics for every page (P7-FE-01, P7-FE-02, P7-FE-06), in the root layout: it decides once whether this
 * page sends events (the settings, maintenance, an automated browser), sends a page view for every page
 * shown, and loads Google Analytics only with an id and the visitor's consent. It draws nothing.
 */
export function AnalyticsRoot({
  switches,
  googleAnalyticsId,
  logsDroppedEvents,
}: AnalyticsRootProps): JSX.Element {
  const { isCollecting, isMaintenance, countsAutomatedBrowsers } = switches;
  useEffect(() => {
    startAnalytics({
      isCollecting,
      isMaintenance,
      countsAutomatedBrowsers,
      ...(logsDroppedEvents ? { onDrop: logDroppedEvent } : {}),
    });
  }, [isCollecting, isMaintenance, countsAutomatedBrowsers, logsDroppedEvents]);

  return (
    <>
      {/* `useSearchParams` needs a boundary of its own; the tracker draws nothing. */}
      <Suspense fallback={null}>
        <PageViewTracker />
      </Suspense>
      <GoogleAnalytics measurementId={googleAnalyticsId} />
    </>
  );
}
