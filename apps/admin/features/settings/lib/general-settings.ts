import { GeneralSettingsSchema, THEMES, type GeneralSettings } from '@zappyo/validation';
import { z } from 'zod';

import type { RadioOption } from '@/components/form';

/*
 * The General settings screen (P7-AD-07, settings group `general`): the site name, the tagline and the theme
 * a first-time visitor sees.
 */

export const GeneralSettingsGroupSchema = z.object({
  values: GeneralSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type GeneralSettingsGroup = z.infer<typeof GeneralSettingsGroupSchema>;

export const SITE_NAME_MAX = 60;
export const TAGLINE_MAX = 160;

export const GeneralFormSchema = z.object({
  siteName: z
    .string()
    .trim()
    .min(1, 'Enter the site name.')
    .max(SITE_NAME_MAX, `Use at most ${String(SITE_NAME_MAX)} characters.`),
  tagline: z
    .string()
    .trim()
    .max(TAGLINE_MAX, `Use at most ${String(TAGLINE_MAX)} characters.`),
  defaultTheme: z.enum(THEMES),
});
export type GeneralValues = z.input<typeof GeneralFormSchema>;

const THEME_LABELS: Record<(typeof THEMES)[number], string> = { light: 'Light', dark: 'Dark' };

export const THEME_OPTIONS: readonly RadioOption[] = THEMES.map((theme) => ({
  value: theme,
  label: THEME_LABELS[theme],
}));

export function generalValuesOf(settings: GeneralSettings): GeneralValues {
  return { ...settings };
}
