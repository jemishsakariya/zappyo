/**
 * The public CMS page resource, `GET /v1/pages/{slug}` (kyp/backend/api-design.md, pages; P4-BE-06). Only a
 * published page is answered; a draft, unpublished or deleted page is `404`.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { SlugParamsSchema } from '../common/slug.js';
import { ContentStatusSchema } from '../common/statuses.js';
import { PublicSeoSchema } from '../seo/seo.schemas.js';

export const PublicPageSchema = z.object({
  slug: z.string(),
  title: z.string(),
  /** Cleaned on save by the server's sanitiser; the website cleans it again before it renders it. */
  contentHtml: z.string(),
  /** The page layout; only `default` exists today. */
  templateKey: z.string(),
  /** `false`: the page asks search engines not to index it. */
  isIndexable: z.boolean(),
  publishedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The page's final SEO values (P4-BE-02). */
  seo: PublicSeoSchema,
});

export const PublicPageParamsSchema = SlugParamsSchema;

export type PublicPage = z.infer<typeof PublicPageSchema>;

/**
 * `GET /v1/preview/pages/{pageId}?token=`: the page as it is now, whatever its status, for the website's
 * preview mode (P4-BE-07). Never cached.
 */
export const PreviewPageSchema = PublicPageSchema.extend({
  status: ContentStatusSchema,
  /** `null` until the page is first published. */
  publishedAt: z.iso.datetime().nullable(),
});

export const PreviewPageParamsSchema = z.object({ pageId: IdSchema });

export type PreviewPage = z.infer<typeof PreviewPageSchema>;
