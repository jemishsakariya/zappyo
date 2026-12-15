import { z } from 'zod';

/**
 * What a homepage section shows (kyp/backend/database-design.md section 5). The website renders one
 * component per type; the admin panel offers the types the API lists. The per-type settings schemas come
 * with the homepage module (P3-BE-06).
 */
export const HOMEPAGE_SECTION_TYPES = [
  'FEATURED',
  'TRENDING',
  'NEW',
  'MOST_PLAYED',
  'RECOMMENDED',
  'RECENTLY_PLAYED',
  'FAVORITES',
  'CATEGORIES',
  'CATEGORY',
  'COLLECTION',
  'MANUAL',
  'PROMO_BANNER',
  'SEO_TEXT',
  'AD_SLOT',
  'DEVELOPER_CTA',
] as const;
export const HomepageSectionTypeSchema = z.enum(HOMEPAGE_SECTION_TYPES);
export type HomepageSectionType = z.infer<typeof HomepageSectionTypeSchema>;
