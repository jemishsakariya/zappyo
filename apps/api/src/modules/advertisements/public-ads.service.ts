/**
 * What the website reads about ads (P5-BE-07, P5-BE-08): the whole site's ad configuration and the text of
 * `ads.txt`. Both are kept in Redis in the `ads` read group (`CACHED_READS.adsConfig`, `adsTxt`), which every
 * ad change makes stale through the `ads` tag.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  AdsSettingsSchema,
  ConsentSettingsSchema,
  PublicAdsConfigSchema,
  type PublicAdsConfig,
} from '@zappyo/validation';
import { z } from 'zod';

import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { variantsOf } from '../../common/media/media-urls.js';
import type { Clock } from '../../common/time/clock.js';
import type { SettingsService } from '../settings/index.js';
import type { AdMediaRow, AdsRepository } from './ads.repository.js';
import { adChannelIdOf, publisherIdOf, storedPublicConfigOf } from './ads.rules.js';
import { buildPublicAdsConfig, type ConfigCampaign } from './public-config.builder.js';

export interface PublicAdsService {
  config(): Promise<PublicAdsConfig>;
  /** The saved `ads.txt`; empty when none was saved. */
  adsTxt(): Promise<string>;
}

export interface PublicAdsServiceDependencies {
  database: DatabaseClient;
  repository: AdsRepository;
  settings: Pick<SettingsService, 'getGroup'>;
  cache: Pick<Cache, 'getOrLoad'>;
  clock: Clock;
  publicUrls: Pick<PublicUrls, 'media'>;
}

export function createPublicAdsService({
  database,
  repository,
  settings,
  cache,
  clock,
  publicUrls,
}: PublicAdsServiceDependencies): PublicAdsService {
  /** A campaign image as the public sees it: its widest WebP variant, once it is processed. */
  function imageOf(image: AdMediaRow): ConfigCampaign['image'] {
    if (image.deletedAt !== null || image.kind !== 'IMAGE' || image.status !== 'READY') {
      return null;
    }
    let widest: ConfigCampaign['image'] = null;
    for (const variant of variantsOf(image, publicUrls)) {
      if (variant.format === 'webp' && (widest === null || variant.width > widest.width)) {
        widest = { url: variant.url, width: variant.width, height: variant.height };
      }
    }
    return widest;
  }

  async function load(): Promise<PublicAdsConfig> {
    const [ads, consent, providers, placements, units] = await Promise.all([
      settings.getGroup('ads'),
      settings.getGroup('consent'),
      repository.listProviders(database),
      repository.listPlacements(database),
      repository.listUnits(database),
    ]);
    return buildPublicAdsConfig({
      ads: AdsSettingsSchema.parse(ads.values),
      consent: ConsentSettingsSchema.parse(consent.values),
      providers: providers.map((provider) => {
        const publicConfig = storedPublicConfigOf(provider.key, provider.publicConfig);
        return {
          key: provider.key,
          isEnabled: provider.isEnabled,
          publisherId: publisherIdOf(publicConfig),
          adChannelId: adChannelIdOf(publicConfig),
        };
      }),
      placements: placements.map((placement) => ({
        key: placement.key,
        isEnabled: placement.isEnabled,
        pageTypes: placement.pageTypes,
        devices: placement.devices,
        sizes: {
          desktop: { width: placement.desktopWidth, height: placement.desktopHeight },
          phone: { width: placement.phoneWidth, height: placement.phoneHeight },
        },
        filledBy: placement.filledBy,
        unit:
          placement.unit === null
            ? null
            : {
                provider: placement.unit.provider.key,
                providerUnitId: placement.unit.providerUnitId,
                isEnabled: placement.unit.isEnabled,
              },
        campaigns: placement.campaigns.map(({ campaign }) => ({
          ...campaign,
          image: imageOf(campaign.image),
        })),
      })),
      units: units.map((unit) => ({
        provider: unit.provider.key,
        format: unit.format,
        isEnabled: unit.isEnabled,
      })),
      now: clock.now(),
    });
  }

  return {
    async config() {
      const { name, group, ttlSeconds } = CACHED_READS.adsConfig;
      return cache.getOrLoad(name, { ttlSeconds, group, schema: PublicAdsConfigSchema }, load);
    },

    async adsTxt() {
      const { name, group, ttlSeconds } = CACHED_READS.adsTxt;
      return cache.getOrLoad(
        name,
        { ttlSeconds, group, schema: z.string() },
        async () => AdsSettingsSchema.parse((await settings.getGroup('ads')).values).adsTxt,
      );
    },
  };
}
