import {
  ACCENTS,
  GeneralSettingsSchema,
  THEMES,
  type Accent,
  type GeneralSettings,
} from '@zappyo/validation';
import { z } from 'zod';

import type { RadioOption } from '@/components/form';

/*
 * The General settings screen (P7-AD-07, settings group `general`): the site name, the tagline, the theme
 * a first-time visitor sees and the website's accent colour (P8-AD-14).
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
  accent: z.enum(ACCENTS),
});
export type GeneralValues = z.input<typeof GeneralFormSchema>;

const THEME_LABELS: Record<(typeof THEMES)[number], string> = { light: 'Light', dark: 'Dark' };

export const THEME_OPTIONS: readonly RadioOption[] = THEMES.map((theme) => ({
  value: theme,
  label: THEME_LABELS[theme],
}));

const ACCENT_LABELS: Record<Accent, string> = {
  purple: 'Purple',
  coral: 'Coral',
  blue: 'Blue',
  violet: 'Violet',
  green: 'Green',
};

/** The five accents in the order of the design system (section 3.3), purple first: it is the default. */
export const ACCENT_OPTIONS: readonly (RadioOption & { value: Accent })[] = ACCENTS.map(
  (accent) => ({
    value: accent,
    label: ACCENT_LABELS[accent],
    hint: accent === 'purple' ? 'From the logo. The default.' : undefined,
  }),
);

export function generalValuesOf(settings: GeneralSettings): GeneralValues {
  return { ...settings };
}
