/**
 * `GET /v1/homepage` (kyp/backend/api-design.md, homepage; decision BE-0017): the visible sections in order,
 * each resolved to what the website draws. A section with nothing to show (no public games, a hidden
 * category, an unpublished collection) is left out. Sections that depend on the visitor (`RECENTLY_PLAYED`,
 * `FAVORITES`) carry only their settings; the website fills them.
 */
import { z } from 'zod';

import { PublicCategoryListItemSchema } from '../categories/public-category.schemas.js';
import { PublicCategoryRefSchema, PublicGameSummarySchema } from '../games/public-game.schemas.js';

const base = { key: z.string(), title: z.string() };
const games = z.array(PublicGameSummarySchema);

export const PublicHomepageSectionSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('FEATURED'),
    /** The line above the hero's title. */
    label: z.string(),
    /** The first game is the hero; the others are the tiles beside it. */
    games,
    /** The hero game's wide image (its Featured image), or `null`: the website uses its thumbnail. */
    heroImageUrl: z.url().nullable(),
  }),
  z.object({
    ...base,
    type: z.literal('TRENDING'),
    games,
    /** Positions (1 = first) of the tiles shown 2×2. */
    largeTilePositions: z.array(z.number().int().min(1)),
    /** Featured categories for the chips beside the title. */
    categories: z.array(PublicCategoryListItemSchema),
  }),
  z.object({ ...base, type: z.literal('NEW'), games }),
  z.object({ ...base, type: z.literal('MOST_PLAYED'), games }),
  z.object({ ...base, type: z.literal('RECOMMENDED'), games }),
  z.object({ ...base, type: z.literal('MANUAL'), games }),
  z.object({ ...base, type: z.literal('CATEGORY'), games, category: PublicCategoryRefSchema }),
  z.object({
    ...base,
    type: z.literal('COLLECTION'),
    games,
    collection: z.object({ slug: z.string(), title: z.string() }),
  }),
  z.object({
    ...base,
    type: z.literal('CATEGORIES'),
    categories: z.array(PublicCategoryListItemSchema),
  }),
  z.object({ ...base, type: z.literal('RECENTLY_PLAYED'), limit: z.number().int().min(1) }),
  z.object({ ...base, type: z.literal('FAVORITES'), limit: z.number().int().min(1) }),
  z.object({
    ...base,
    type: z.literal('PROMO_BANNER'),
    headline: z.string(),
    text: z.string(),
    linkUrl: z.string(),
    linkLabel: z.string(),
    colorHue: z.number().int().min(0).max(359).nullable(),
  }),
  z.object({ ...base, type: z.literal('SEO_TEXT'), bodyHtml: z.string() }),
  z.object({ ...base, type: z.literal('AD_SLOT'), placementKey: z.string() }),
  z.object({
    ...base,
    type: z.literal('DEVELOPER_CTA'),
    heading: z.string(),
    text: z.string(),
    linkLabel: z.string(),
  }),
]);

export const PublicHomepageSchema = z.object({ data: z.array(PublicHomepageSectionSchema) });

export type PublicHomepageSection = z.infer<typeof PublicHomepageSectionSchema>;
export type PublicHomepage = z.infer<typeof PublicHomepageSchema>;
