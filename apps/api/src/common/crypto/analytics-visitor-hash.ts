/**
 * The analytics visitor hash (decision 0030 section 3, P7-BE-03): HMAC-SHA-256 of the browser's per-tab id
 * keyed with the day's random salt. The salt's life and storage are the analytics module's
 * (`modules/analytics/visitor-hash.ts`).
 */
import { createHmac } from 'node:crypto';

/** The hash of one tab id with one day's salt (hex), as 64 hex characters. */
export function analyticsVisitorHashOf(tabId: string, saltHex: string): string {
  return createHmac('sha256', Buffer.from(saltHex, 'hex')).update(tabId).digest('hex');
}
