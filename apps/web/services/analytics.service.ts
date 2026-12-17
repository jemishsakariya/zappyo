/*
 * Our own analytics events, from the browser (`POST /v1/analytics/events`, P7-FE-01; kyp/backend/analytics.md
 * section 3). Through the same-origin `/api` address, so the policy's `connect-src 'self'` covers it. The API
 * answers `202` with an empty body; nothing is ever read back.
 */
import type { AnalyticsEventBatchBody } from '@zappyo/validation';
import { z } from 'zod';

import { apiBaseUrl } from '#api-base-url';

import { apiRequest } from './api-client';

/** The ingestion route. */
export const ANALYTICS_EVENTS_PATH = '/v1/analytics/events';

/** The answer is `202` with no body: nothing in it is used. */
const IgnoredAnswerSchema = z.unknown();

/** Sends one batch while the page stays, as a keep-alive request. Throws the API client's typed errors. */
export async function sendAnalyticsBatch(body: AnalyticsEventBatchBody): Promise<void> {
  await apiRequest(ANALYTICS_EVENTS_PATH, {
    schema: IgnoredAnswerSchema,
    method: 'POST',
    body,
    keepalive: true,
  });
}

/**
 * Hands one batch to the browser as the page goes away (`navigator.sendBeacon`), which sends it after the
 * page is gone. `false` when the browser has no beacon or would not take it: send it another way.
 */
export function beaconAnalyticsBatch(body: AnalyticsEventBatchBody): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') {
    return false;
  }
  const data = new Blob([JSON.stringify(body)], { type: 'application/json' });
  return navigator.sendBeacon(`${apiBaseUrl()}${ANALYTICS_EVENTS_PATH}`, data);
}
