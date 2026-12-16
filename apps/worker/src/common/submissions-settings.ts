/**
 * The `submissions` settings group as the worker reads it: the stored values over the defaults, as the API
 * does. Values that no longer match the schema fall back to the defaults.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  SETTINGS_DEFAULTS,
  SubmissionsSettingsSchema,
  type SubmissionsSettings,
} from '@zappyo/validation';

export async function readSubmissionsSettings(
  database: DatabaseClient,
): Promise<SubmissionsSettings> {
  const row = await database.siteSetting.findUnique({
    where: { groupKey: 'submissions' },
    select: { value: true },
  });
  const stored: unknown = row?.value;
  const parsed = SubmissionsSettingsSchema.safeParse({
    ...SETTINGS_DEFAULTS.submissions,
    ...(typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? stored : {}),
  });
  return parsed.success ? parsed.data : SETTINGS_DEFAULTS.submissions;
}
