/**
 * Seeds one `site_settings` row per settings group with its defaults from @zappyo/validation. A group that
 * already has a row is never touched, so running the seed again keeps what admins saved.
 */
import { SETTINGS_DEFAULTS, SETTINGS_GROUP_KEYS } from '@zappyo/validation';

import type { DatabaseClient } from '../client.js';

export interface SettingsSeedReport {
  groupsCreated: string[];
}

export async function seedSettings(database: DatabaseClient): Promise<SettingsSeedReport> {
  const existing = new Set(
    (await database.siteSetting.findMany({ select: { groupKey: true } })).map(
      (row) => row.groupKey,
    ),
  );
  const missing = SETTINGS_GROUP_KEYS.filter((group) => !existing.has(group));
  await database.siteSetting.createMany({
    data: missing.map((group) => ({ groupKey: group, value: SETTINGS_DEFAULTS[group] })),
    skipDuplicates: true,
  });
  return { groupsCreated: missing };
}
