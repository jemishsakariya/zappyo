/**
 * `build-seo-reports` (kyp/backend/jobs-and-worker.md, maintenance queue), daily at 05:30 UTC and when an
 * admin presses "Check again". The API checks every public page's metadata and every link to this site in
 * public content, and replaces the stored report rows (P4-BE-05, decision BE-0010); this job only asks.
 */
import { BUILD_SEO_REPORTS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const buildSeoReportsJob = defineJob(
  BUILD_SEO_REPORTS,
  async (_payload, { internalApi, logger, signal }) => {
    const found = await internalApi.buildSeoReports(signal);
    logger.info(found, 'SEO reports built');
  },
);
