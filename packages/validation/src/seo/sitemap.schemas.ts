/**
 * Sitemap and robots data (kyp/backend/api-design.md, seo; P4-BE-04; kyp/frontend/seo.md section 5). The API
 * gives paths and change times only; the website builds the XML and `robots.txt` with its canonical origin.
 *
 * - `GET /v1/seo/sitemap`: one row per sitemap type, with its URL count and how many files it needs.
 * - `GET /v1/seo/sitemap/{type}?page=`: one file's entries, `SITEMAP_PAGE_SIZE` at most.
 * - `GET /v1/seo/robots`: the `Disallow` paths.
 */
import { z } from 'zod';

import { PaginationMetaSchema } from '../common/pagination.js';

/** The sitemap types, in the order the sitemap index lists them. */
export const SITEMAP_TYPES = [
  'static',
  'games',
  'categories',
  'tags',
  'collections',
  'pages',
  'blog',
] as const;

/** URLs per sitemap file: the website's file split (`games-1`, `games-2`, …), well under the 50,000 limit. */
export const SITEMAP_PAGE_SIZE = 5000;

/**
 * Paths `robots.txt` always disallows, whatever the admin adds: the personal and account pages, the
 * website's own internal routes, and the admin and preview paths. `/search` is not here: it is
 * `noindex, follow`, and a crawler must be able to read that (kyp/frontend/seo.md section 5).
 */
export const ROBOTS_ALWAYS_DISALLOWED = [
  '/favorites',
  '/recently-played',
  '/login',
  '/register',
  '/account',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/internal/',
  '/api/',
  '/admin/',
  '/preview/',
] as const;

export const SitemapTypeSchema = z.enum(SITEMAP_TYPES);

export const SitemapFileSchema = z.object({
  type: SitemapTypeSchema,
  /** URLs in this type. */
  count: z.number().int().min(0),
  /** Files it needs (`ceil(count / SITEMAP_PAGE_SIZE)`); `0` when it has no URL. */
  pages: z.number().int().min(0),
  /** The latest change of a listed item, or `null` when none is known. */
  lastModified: z.iso.datetime().nullable(),
});

export const SitemapIndexSchema = z.object({ sitemaps: z.array(SitemapFileSchema) });

export const SitemapEntrySchema = z.object({
  /** The site path, such as `/games/space-run`: the website adds the canonical origin. */
  path: z.string(),
  lastModified: z.iso.datetime().nullable(),
  /** A game's thumbnail for the image entry; `null` for the other types. */
  imageUrl: z.string().nullable(),
});

export const SitemapParamsSchema = z.object({ type: SitemapTypeSchema });

export const SitemapPageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export const SitemapPageSchema = z.object({
  data: z.array(SitemapEntrySchema),
  meta: PaginationMetaSchema,
});

export const RobotsRulesSchema = z.object({
  /** `Disallow` paths: `ROBOTS_ALWAYS_DISALLOWED`, then the admin's own, without duplicates. */
  disallow: z.array(z.string()),
  /** The sitemap index path, for the `Sitemap:` line. */
  sitemapPath: z.string(),
});

export type SitemapType = z.infer<typeof SitemapTypeSchema>;
export type SitemapFile = z.infer<typeof SitemapFileSchema>;
export type SitemapIndex = z.infer<typeof SitemapIndexSchema>;
export type SitemapEntry = z.infer<typeof SitemapEntrySchema>;
export type SitemapPage = z.infer<typeof SitemapPageSchema>;
export type RobotsRules = z.infer<typeof RobotsRulesSchema>;
