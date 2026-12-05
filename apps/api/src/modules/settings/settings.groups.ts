/**
 * The settings groups the engine knows. Each one comes from @zappyo/validation: its schema, its defaults and
 * its secret field names. Adding a group means adding those there (and its seed entry, which reads the same
 * defaults); this file and the service need no change.
 */
import {
  SETTINGS_DEFAULTS,
  SETTINGS_GROUP_KEYS,
  SETTINGS_GROUPS,
  SETTINGS_SECRET_FIELDS,
} from '@zappyo/validation';
import type { z } from 'zod';

export interface SettingsGroupDefinition {
  key: string;
  /** Checks a whole group of values. */
  schema: z.ZodType<Record<string, unknown>>;
  /** Used while the group has never been saved. */
  defaults: Record<string, unknown>;
  /** Names of the group's secret fields (stored encrypted, never returned). */
  secretFields: readonly string[];
}

export type SettingsGroupDefinitions = ReadonlyMap<string, SettingsGroupDefinition>;

export function settingsGroupDefinitions(): SettingsGroupDefinitions {
  return new Map(
    SETTINGS_GROUP_KEYS.map((key) => [
      key,
      {
        key,
        schema: SETTINGS_GROUPS[key],
        defaults: SETTINGS_DEFAULTS[key],
        secretFields: SETTINGS_SECRET_FIELDS[key],
      },
    ]),
  );
}
