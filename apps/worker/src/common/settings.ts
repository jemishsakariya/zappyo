/**
 * The worker's one way to read settings (P7-BE-10): a group's stored values over its defaults, as the API's
 * settings engine does (kyp/backend/api-design.md, settings). Stored values that no longer match the group's
 * schema fall back to the defaults, so a bad save never makes a job run with looser limits. Each call reads
 * the database, so a job always runs with the values saved before it started.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  FeatureFlagSchema,
  SETTINGS_DEFAULTS,
  SETTINGS_GROUPS,
  type FeatureFlag,
  type SettingsGroupKey,
  type SettingsValues,
} from '@zappyo/validation';
import type { z } from 'zod';

/** Each group's schema, typed by its key, so a read is typed by the group it names. */
const SCHEMAS: { readonly [Group in SettingsGroupKey]: z.ZodType<SettingsValues<Group>> } =
  SETTINGS_GROUPS;

/** The values of one settings group. */
export async function readSettings<Group extends SettingsGroupKey>(
  database: DatabaseClient,
  group: Group,
): Promise<SettingsValues<Group>> {
  const schema = SCHEMAS[group];
  const defaults: SettingsValues<Group> = SETTINGS_DEFAULTS[group];
  const row = await database.siteSetting.findUnique({
    where: { groupKey: group },
    select: { value: true },
  });
  const stored: unknown = row?.value;
  const parsed = schema.safeParse({
    ...defaults,
    ...(typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? stored : {}),
  });
  return parsed.success ? parsed.data : defaults;
}

/**
 * Whether a feature flag (settings group `features`, decision 0030 section 7) is on. A flag never saved
 * reads as its default (on). An unknown flag name is a programming error and throws.
 */
export async function isFeatureEnabled(database: DatabaseClient, flag: string): Promise<boolean> {
  const name = knownFlag(flag);
  return (await readSettings(database, 'features'))[name];
}

function knownFlag(flag: string): FeatureFlag {
  const parsed = FeatureFlagSchema.safeParse(flag);
  if (!parsed.success) {
    throw new Error(`There is no feature flag named "${flag}".`);
  }
  return parsed.data;
}
