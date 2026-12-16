/**
 * The SEO reports (P4-BE-05; kyp/backend/api-design.md, seo): pages that miss metadata and links in content
 * that lead nowhere. The worker's `build-seo-reports` job asks the API to build both (daily, or when an
 * admin asks with `POST /v1/admin/seo/reports/check`); the admin panel reads the stored rows.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SeoEntityTypeSchema, SeoReportTypeSchema } from '../content/content-enums.js';

/** What is wrong: metadata is missing or too long; a link's page does not exist or is not public. */
export const SEO_REPORT_PROBLEMS = ['MISSING', 'TOO_LONG', 'NOT_FOUND', 'UNPUBLISHED'] as const;
export const SeoReportProblemSchema = z.enum(SEO_REPORT_PROBLEMS);

/** The metadata a missing-metadata row is about. */
export const SEO_METADATA_FIELDS = ['title', 'description', 'socialImage'] as const;
export const SeoMetadataFieldSchema = z.enum(SEO_METADATA_FIELDS);

/** How a broken-link row names an FAQ answer in its `field`: `faq:{faqId}`. */
export const FAQ_ANSWER_FIELD_PREFIX = 'faq:';

export const SeoReportItemSchema = z.object({
  id: IdSchema,
  reportType: SeoReportTypeSchema,
  /**
   * The item whose page has the problem. A link in an FAQ answer belongs to the FAQ's game or category; for
   * a site or developer FAQ it is `STATIC_ROUTE` with the FAQ group's id.
   */
  entityType: SeoEntityTypeSchema,
  entityId: IdSchema,
  /** The item's title or name now (the FAQ group's title for a site or developer FAQ); `null` once gone. */
  name: z.string().nullable(),
  /**
   * Missing metadata: `title`, `description` or `socialImage`. A broken link: the HTML field that holds it
   * (for example `contentHtml`), or `faq:{faqId}` for an FAQ answer.
   */
  field: z.string(),
  problem: SeoReportProblemSchema,
  /** A broken link's path on this site; `null` for missing metadata. */
  linkPath: z.string().nullable(),
  checkedAt: z.iso.datetime(),
});

/** `GET /v1/admin/seo/reports/missing-metadata` and `…/broken-links`. */
export const ListSeoReportQuerySchema = PaginationQuerySchema.extend({
  entityType: SeoEntityTypeSchema.optional(),
  problem: SeoReportProblemSchema.optional(),
});

/** `GET /v1/admin/seo/reports/status`: when the reports were last built and what they found. */
export const SeoReportStatusSchema = z.object({
  /** `null` until the first build. */
  lastCheckedAt: z.iso.datetime().nullable(),
  missingMetadataCount: z.number().int().min(0),
  brokenLinkCount: z.number().int().min(0),
});

/** Not public API: the worker builds the reports through this route. */
export const INTERNAL_BUILD_SEO_REPORTS_PATH = '/internal/seo/reports/build';

export const SeoReportsBuildResultSchema = z.object({
  missingMetadata: z.number().int().min(0),
  brokenLinks: z.number().int().min(0),
});

export type SeoReportProblem = z.infer<typeof SeoReportProblemSchema>;
export type SeoMetadataField = z.infer<typeof SeoMetadataFieldSchema>;
export type SeoReportItem = z.infer<typeof SeoReportItemSchema>;
export type ListSeoReportQuery = z.infer<typeof ListSeoReportQuerySchema>;
export type SeoReportStatus = z.infer<typeof SeoReportStatusSchema>;
export type SeoReportsBuildResult = z.infer<typeof SeoReportsBuildResultSchema>;
