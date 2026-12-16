import {
  SeoReportItemSchema,
  SeoReportStatusSchema,
  type ListSeoReportQuery,
  type SeoReportItem,
  type SeoReportStatus,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the SEO report routes (kyp/backend/api-design.md, seo; P4-BE-05). The worker builds both
 * reports daily or when an admin asks; these read the stored rows. Every route needs `seo.manage`.
 */

/** `GET /seo/reports/missing-metadata`: public, indexable items with a missing or too-long value. */
export function listMissingMetadata(
  params: ListSeoReportQuery,
  signal?: AbortSignal,
): Promise<ListResult<SeoReportItem>> {
  return apiClient.list('/seo/reports/missing-metadata', SeoReportItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /seo/reports/broken-links`: links in public content to a page that is missing or not public. */
export function listBrokenLinks(
  params: ListSeoReportQuery,
  signal?: AbortSignal,
): Promise<ListResult<SeoReportItem>> {
  return apiClient.list('/seo/reports/broken-links', SeoReportItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /seo/reports/status`: when the reports were last built and what they found. */
export function getReportStatus(signal?: AbortSignal): Promise<SeoReportStatus> {
  return apiClient.get('/seo/reports/status', SeoReportStatusSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `POST /seo/reports/check`: builds both reports now (`202`); `status` shows a newer `lastCheckedAt`. */
export async function checkReports(): Promise<void> {
  await apiClient.send('POST', '/seo/reports/check', z.object({ queued: z.literal(true) }));
}
