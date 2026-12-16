/**
 * Seeds the advertising rows every install needs (P5-BE-01; decision 0027): one row per provider the code
 * knows and the website's six system placements, all switched off. Only missing rows are created, so an
 * admin's changes are never undone by a later seed.
 */
import {
  AD_PROVIDER_KEYS,
  AD_PROVIDER_PUBLIC_DEFAULTS,
  AD_DEVICES,
  SYSTEM_AD_PLACEMENTS,
} from '@zappyo/validation';

import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';

export interface AdvertisingSeedReport {
  /** Keys of the provider rows created; empty when they all existed. */
  providersCreated: string[];
  /** Keys of the system placements created; empty when they all existed. */
  placementsCreated: string[];
}

export async function seedAdvertising(database: DatabaseClient): Promise<AdvertisingSeedReport> {
  return runInTransaction(database, async (transaction) => {
    const providersCreated: string[] = [];
    const existingProviders = new Set(
      (await transaction.adProvider.findMany({ select: { key: true } })).map((row) => row.key),
    );
    for (const key of AD_PROVIDER_KEYS) {
      if (!existingProviders.has(key)) {
        await transaction.adProvider.create({
          data: { key, isEnabled: false, publicConfig: AD_PROVIDER_PUBLIC_DEFAULTS[key] },
        });
        providersCreated.push(key);
      }
    }

    const placementsCreated: string[] = [];
    const existingPlacements = new Set(
      (await transaction.adPlacement.findMany({ select: { key: true } })).map((row) => row.key),
    );
    for (const [index, placement] of SYSTEM_AD_PLACEMENTS.entries()) {
      if (!existingPlacements.has(placement.key)) {
        await transaction.adPlacement.create({
          data: {
            key: placement.key,
            name: placement.name,
            description: placement.description,
            isSystem: true,
            pageTypes: [...placement.pageTypes],
            devices: [...AD_DEVICES],
            desktopWidth: placement.sizes.desktop.width,
            desktopHeight: placement.sizes.desktop.height,
            phoneWidth: placement.sizes.phone.width,
            phoneHeight: placement.sizes.phone.height,
            isEnabled: false,
            sortOrder: index,
          },
        });
        placementsCreated.push(placement.key);
      }
    }
    return { providersCreated, placementsCreated };
  });
}
