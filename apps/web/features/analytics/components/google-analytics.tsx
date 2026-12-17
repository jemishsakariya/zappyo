'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { useConsent } from '@/features/consent';

import {
  isGoogleAnalyticsAllowed,
  loadGoogleAnalytics,
  pageGtag,
  sendGooglePageView,
} from '../providers/google-analytics';

type GoogleAnalyticsProps = {
  /** The checked measurement id of the public settings; `null` keeps Google Analytics off. */
  measurementId: string | null;
};

/**
 * Loads Google Analytics once the visitor's consent allows it, when an admin has set an id (P7-FE-06), and
 * sends a page view for every page shown from then on. Without both, it does nothing.
 */
export function GoogleAnalytics({ measurementId }: GoogleAnalyticsProps): null {
  const { consent, status } = useConsent();
  const pathname = usePathname();
  const isAllowed = isGoogleAnalyticsAllowed(measurementId, consent, status === 'settled');

  useEffect(() => {
    if (!isAllowed || measurementId === null) {
      return;
    }
    const gtag = pageGtag(window);
    if (gtag === null) {
      return;
    }
    loadGoogleAnalytics(measurementId, document, gtag);
    sendGooglePageView(gtag, measurementId, window.location, document.title);
  }, [isAllowed, measurementId, pathname]);

  return null;
}
