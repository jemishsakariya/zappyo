/**
 * The `uploads` settings group as the worker reads it: the stored values over the defaults, as the API
 * does. Values that no longer match the schema fall back to the defaults, so a bad save never stops
 * processing with looser limits.
 */
import type { DatabaseClient } from '@zappyo/database';
import { SETTINGS_DEFAULTS, UploadsSettingsSchema, type UploadsSettings } from '@zappyo/validation';

export async function readUploadsSettings(database: DatabaseClient): Promise<UploadsSettings> {
  const row = await database.siteSetting.findUnique({
    where: { groupKey: 'uploads' },
    select: { value: true },
  });
  const stored: unknown = row?.value;
  const parsed = UploadsSettingsSchema.safeParse({
    ...SETTINGS_DEFAULTS.uploads,
    ...(typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? stored : {}),
  });
  return parsed.success ? parsed.data : SETTINGS_DEFAULTS.uploads;
}
