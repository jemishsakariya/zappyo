/**
 * The content and SEO enums of Phase 4 (kyp/backend/database-design.md section 8). They equal the database
 * enums; a test in @zappyo/database compares them with the generated Prisma enums.
 */
import { z } from 'zod';

/** What a stored SEO override belongs to. `STATIC_ROUTE` rows name a fixed page by `routeKey`. */
export const SEO_ENTITY_TYPES = [
  'GAME',
  'CATEGORY',
  'TAG',
  'COLLECTION',
  'CONTENT_PAGE',
  'BLOG_POST',
  'STATIC_ROUTE',
] as const;
export const SeoEntityTypeSchema = z.enum(SEO_ENTITY_TYPES);
export type SeoEntityType = z.infer<typeof SeoEntityTypeSchema>;

/** The kinds of rows the SEO report job stores (P4-BE-05). */
export const SEO_REPORT_TYPES = ['MISSING_METADATA', 'BROKEN_LINK'] as const;
export const SeoReportTypeSchema = z.enum(SEO_REPORT_TYPES);
export type SeoReportType = z.infer<typeof SeoReportTypeSchema>;

/** The items that keep a revision history. */
export const CONTENT_REVISION_ENTITY_TYPES = ['CONTENT_PAGE', 'BLOG_POST'] as const;
export const ContentRevisionEntityTypeSchema = z.enum(CONTENT_REVISION_ENTITY_TYPES);
export type ContentRevisionEntityType = z.infer<typeof ContentRevisionEntityTypeSchema>;

/**
 * Where a FAQ group shows. `GAME` and `CATEGORY` groups belong to one game or category; `GLOBAL` groups are
 * the site FAQ; `DEVELOPER` groups are the FAQ of the developer pages (Phase 6).
 */
export const FAQ_SCOPES = ['GLOBAL', 'GAME', 'CATEGORY', 'DEVELOPER'] as const;
export const FaqScopeSchema = z.enum(FAQ_SCOPES);
export type FaqScope = z.infer<typeof FaqScopeSchema>;

export const NAVIGATION_LOCATIONS = ['HEADER', 'SIDEBAR', 'FOOTER', 'SOCIAL'] as const;
export const NavigationLocationSchema = z.enum(NAVIGATION_LOCATIONS);
export type NavigationLocation = z.infer<typeof NavigationLocationSchema>;

/**
 * What a menu item points at. `CATEGORY`, `PAGE` and `COLLECTION` items keep the item's id as their target,
 * so a renamed item's link follows the new slug; `INTERNAL_PATH` keeps a path; `EXTERNAL` an https URL.
 */
export const NAVIGATION_LINK_TYPES = [
  'INTERNAL_PATH',
  'CATEGORY',
  'PAGE',
  'COLLECTION',
  'EXTERNAL',
] as const;
export const NavigationLinkTypeSchema = z.enum(NAVIGATION_LINK_TYPES);
export type NavigationLinkType = z.infer<typeof NavigationLinkTypeSchema>;
