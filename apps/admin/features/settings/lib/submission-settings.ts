import {
  GAME_TYPES,
  GameTypeSchema,
  SubmissionsSettingsSchema,
  type SubmissionsSettings,
} from '@zappyo/validation';
import { z } from 'zod';

import type { FieldOption } from '@/components/form';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';

/*
 * The Submissions settings screen (P6-AD-10, settings group `submissions`; decision 0028 section 3): whether
 * developers can send games, what they may send and how long unfinished submissions are kept. Submissions
 * are open only when the switch is on **and** the `developer-terms` page is published.
 */

export const SubmissionsSettingsGroupSchema = z.object({
  values: SubmissionsSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type SubmissionsSettingsGroup = z.infer<typeof SubmissionsSettingsGroupSchema>;

/** A whole number from `min` to `max`, with messages that name the unit and the range. */
function wholeNumber(unit: string, min: number, max: number) {
  const range = `Use a number from ${min.toLocaleString('en-GB')} to ${max.toLocaleString('en-GB')}.`;
  return z
    .number({ message: `Enter a number of ${unit}.` })
    .int(`Enter a whole number of ${unit}.`)
    .min(min, range)
    .max(max, range);
}

export const SubmissionsFormSchema = z.object({
  isOpen: z.boolean(),
  allowedGameTypes: z.array(GameTypeSchema).min(1, 'Allow at least one game type.'),
  maxZipSizeMb: wholeNumber('MB', 1, 5_000),
  maxImageSizeMb: wholeNumber('MB', 1, 50),
  maxScreenshots: wholeNumber('screenshots', 0, 20),
  maxPerEmailPerDay: wholeNumber('submissions', 1, 100),
  unverifiedExpiryHours: wholeNumber('hours', 1, 720),
  changesRequestedExpiryDays: wholeNumber('days', 1, 365),
  rejectedRetentionDays: wholeNumber('days', 1, 3_650),
});
export type SubmissionsValues = z.input<typeof SubmissionsFormSchema>;

/** The game types a developer may choose, in the order of `GAME_TYPES`. */
export const GAME_TYPE_OPTIONS: readonly FieldOption[] = GAME_TYPES.map((type) => ({
  value: type,
  label: GAME_TYPE_LABELS[type],
}));

export function submissionsValuesOf(settings: SubmissionsSettings): SubmissionsValues {
  return { ...settings, allowedGameTypes: [...settings.allowedGameTypes] };
}

/** Where the website's developer form stands: what the switch and the terms page together mean. */
export type SubmissionsState = 'open' | 'switched-off' | 'no-terms' | 'unknown-terms';

/**
 * Whether developers can send games now. `termsPublished` is `null` when the admin cannot see the pages.
 */
export function submissionsStateOf(
  isOpen: boolean,
  termsPublished: boolean | null,
): SubmissionsState {
  if (!isOpen) {
    return 'switched-off';
  }
  if (termsPublished === null) {
    return 'unknown-terms';
  }
  return termsPublished ? 'open' : 'no-terms';
}

export const SUBMISSIONS_STATE_TEXT: Record<SubmissionsState, string> = {
  open: 'Developers can send games now: the switch is on and the developer terms page is published.',
  'switched-off':
    'Submissions are closed: the switch is off. The website shows that the form is closed.',
  'no-terms':
    'Submissions are closed: the switch is on, but the developer terms page is not published. Publish it and the form opens.',
  'unknown-terms':
    'Submissions open only while the developer terms page is published too. Ask someone who manages pages to check it.',
};
