import { MaintenanceSettingsSchema, type MaintenanceSettings } from '@zappyo/validation';
import { z } from 'zod';

import { wholeNumber } from './settings-form';

/*
 * The Maintenance mode screen (P7-AD-07, settings group `maintenance`): while it is on, the website shows
 * the message to every visitor and its pages answer `503` with `Retry-After`; the admin panel keeps working.
 * Turning it on needs the typed confirmation.
 */

export const MaintenanceSettingsGroupSchema = z.object({
  values: MaintenanceSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type MaintenanceSettingsGroup = z.infer<typeof MaintenanceSettingsGroupSchema>;

/** What the admin types to turn maintenance mode on. */
export const MAINTENANCE_CONFIRMATION = 'MAINTENANCE';

export const MESSAGE_MAX = 500;
const SECONDS_PER_MINUTE = 60;

export const MaintenanceFormSchema = z.object({
  isEnabled: z.boolean(),
  message: z
    .string()
    .trim()
    .max(MESSAGE_MAX, `Use at most ${String(MESSAGE_MAX)} characters.`),
  /** Shown in minutes; the group keeps seconds (`retryAfterSeconds`, 60 to 86,400). */
  retryAfterMinutes: wholeNumber('minutes', 1, 1_440),
});
export type MaintenanceValues = z.input<typeof MaintenanceFormSchema>;
export type MaintenanceOutput = z.output<typeof MaintenanceFormSchema>;

export function maintenanceValuesOf(settings: MaintenanceSettings): MaintenanceValues {
  return {
    isEnabled: settings.isEnabled,
    message: settings.message,
    retryAfterMinutes: Math.max(1, Math.round(settings.retryAfterSeconds / SECONDS_PER_MINUTE)),
  };
}

/** The group's values for a save. */
export function maintenanceSettingsOf(values: MaintenanceOutput): MaintenanceSettings {
  return {
    isEnabled: values.isEnabled,
    message: values.message,
    retryAfterSeconds: values.retryAfterMinutes * SECONDS_PER_MINUTE,
  };
}

/** Only switching it on asks for the typed confirmation; saving it on again or off does not. */
export function turnsMaintenanceOn(saved: MaintenanceSettings, next: MaintenanceOutput): boolean {
  return !saved.isEnabled && next.isEnabled;
}
