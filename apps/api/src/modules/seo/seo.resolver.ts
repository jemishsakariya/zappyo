/**
 * Gives public responses their `seo` block (P4-BE-02, decision 0025): the item's overrides merged over the
 * `seo` settings by `buildPublicSeo`. The public game, category, tag and collection services call it for
 * their detail pages; `GET /v1/seo/settings` uses it for the fixed pages.
 *
 * The settings come from Redis (`CACHED_READS.seoSettings`); each item costs one small query for its
 * override row. The public SEO settings are cached whole (`CACHED_READS.publicSeoSettings`).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  PublicSeoSettingsSchema,
  SeoSettingsSchema,
  STATIC_SEO_ROUTE_KEYS,
  StructuredDataSettingsSchema,
  type PublicSeo,
  type PublicSeoSettings,
  type SeoSettings,
  type StaticSeoRouteKey,
} from '@zappyo/validation';

import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { readyImageUrlOf } from '../../common/media/media-urls.js';
import type { SeoOverrideRow, SeoOwner, SeoRepository } from './seo.repository.js';
import { buildPublicSeo, type SeoOverrides, type SeoSite, type SeoSubject } from './seo.rules.js';
import { STATIC_SEO_ROUTES } from './seo.static-routes.js';

export interface SeoResolver {
  /** The `seo` settings group (cached). */
  settings(): Promise<SeoSettings>;
  /** The site parts every page's values use. */
  site(): Promise<SeoSite>;
  /** An item page's final values: its override row merged over the defaults. */
  forItem(
    owner: Exclude<SeoOwner, { entityType: 'STATIC_ROUTE' }>,
    subject: SeoSubject,
  ): Promise<PublicSeo>;
  /** What `GET /v1/seo/settings` answers (cached). */
  publicSettings(): Promise<PublicSeoSettings>;
}

export interface SeoResolverDependencies {
  database: DatabaseClient;
  repository: SeoRepository;
  cache: Pick<Cache, 'getOrLoad'>;
  publicUrls: Pick<PublicUrls, 'media'>;
  /** The `seo` settings group, uncached (the resolver caches it). */
  loadSeoSettings: () => Promise<SeoSettings>;
  /** The site name and tagline (the cached public settings). */
  readSiteIdentity: () => Promise<{ siteName: string; tagline: string }>;
}

/** An override row as the rules take it; its image only once processed. */
export function overridesOf(
  row: SeoOverrideRow | null,
  publicUrls: Pick<PublicUrls, 'media'>,
): SeoOverrides | null {
  if (row === null) {
    return null;
  }
  const structured = StructuredDataSettingsSchema.safeParse(row.structuredDataSettings);
  const image = row.ogImageMedia?.deletedAt === null ? row.ogImageMedia : null;
  return {
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    canonicalPath: row.canonicalPath,
    ogTitle: row.ogTitle,
    ogDescription: row.ogDescription,
    ogImageUrl: readyImageUrlOf(image, publicUrls),
    disabledStructuredData: structured.success ? structured.data.disabledTypes : [],
  };
}

export function staticRouteSubject(key: StaticSeoRouteKey): SeoSubject {
  const route = STATIC_SEO_ROUTES[key];
  return { ...route, isIndexable: true, imageUrl: null };
}

export function createSeoResolver({
  database,
  repository,
  cache,
  publicUrls,
  loadSeoSettings,
  readSiteIdentity,
}: SeoResolverDependencies): SeoResolver {
  async function settings(): Promise<SeoSettings> {
    const { name, group, ttlSeconds } = CACHED_READS.seoSettings;
    return cache.getOrLoad(name, { ttlSeconds, group, schema: SeoSettingsSchema }, loadSeoSettings);
  }

  async function site(): Promise<SeoSite> {
    const [seo, identity] = await Promise.all([settings(), readSiteIdentity()]);
    return {
      siteName: identity.siteName,
      tagline: identity.tagline,
      settings: seo,
      defaultSocialImageUrl:
        seo.defaultSocialImageKey === null ? null : publicUrls.media(seo.defaultSocialImageKey),
    };
  }

  async function buildPublicSettings(): Promise<PublicSeoSettings> {
    const [current, seo, rows] = await Promise.all([
      site(),
      settings(),
      repository.findStaticRouteOverrides(database),
    ]);
    const staticRoutes = Object.fromEntries(
      STATIC_SEO_ROUTE_KEYS.map((key) => {
        const row = rows.find((candidate) => candidate.routeKey === key) ?? null;
        return [
          key,
          buildPublicSeo(staticRouteSubject(key), overridesOf(row, publicUrls), current),
        ];
      }),
    );
    return PublicSeoSettingsSchema.parse({
      canonicalOrigin: seo.canonicalOrigin,
      googleSiteVerification: seo.googleSiteVerification,
      bingSiteVerification: seo.bingSiteVerification,
      defaultSocialImageUrl: current.defaultSocialImageUrl,
      staticRoutes,
    });
  }

  return {
    settings,
    site,

    async forItem(owner, subject) {
      const [current, row] = await Promise.all([site(), repository.findOverride(database, owner)]);
      return buildPublicSeo(subject, overridesOf(row, publicUrls), current);
    },

    async publicSettings() {
      const { name, group, ttlSeconds } = CACHED_READS.publicSeoSettings;
      return cache.getOrLoad(
        name,
        { ttlSeconds, group, schema: PublicSeoSettingsSchema },
        buildPublicSettings,
      );
    },
  };
}
