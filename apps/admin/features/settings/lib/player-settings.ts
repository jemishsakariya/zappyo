import {
  PlayerSettingsSchema,
  PROGRESS_MAX_BYTES,
  PROGRESS_MIN_LIMIT_BYTES,
  RegistrationSettingsSchema,
  ValidationIssueSchema,
  type PlayerSettings,
  type RegistrationSettings,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { ApiError, isApiError } from '@/services/api-error';

/*
 * The player settings screen (P3-AD-10): the `registration` group (whether visitors can create accounts)
 * and the `player` group (when a game's rating shows, the largest saved progress). Each form sends its whole
 * group, as the API replaces it.
 */

export const RATING_MINIMUM_VOTES_MAX = 10_000;

/** A group as the API answers it, its values checked with the group's own schema. */
export const RegistrationSettingsGroupSchema = z.object({
  values: RegistrationSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type RegistrationSettingsGroup = z.infer<typeof RegistrationSettingsGroupSchema>;

export const PlayerSettingsGroupSchema = z.object({
  values: PlayerSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type PlayerSettingsGroup = z.infer<typeof PlayerSettingsGroupSchema>;

export const RegistrationFormSchema = z.object({ isOpen: z.boolean() });
export type RegistrationValues = z.input<typeof RegistrationFormSchema>;

export const PlayerFormSchema = z.object({
  ratingMinimumVotes: z
    .number({ message: 'Enter a number of votes.' })
    .int('Enter a whole number of votes.')
    .min(0, 'Use 0 votes or more.')
    .max(RATING_MINIMUM_VOTES_MAX, 'Use at most 10,000 votes.'),
  progressMaxBytes: z
    .number({ message: 'Enter a number of bytes.' })
    .int('Enter a whole number of bytes.')
    .min(
      PROGRESS_MIN_LIMIT_BYTES,
      `Use at least ${PROGRESS_MIN_LIMIT_BYTES.toLocaleString('en-GB')} bytes.`,
    )
    .max(PROGRESS_MAX_BYTES, `Use at most ${PROGRESS_MAX_BYTES.toLocaleString('en-GB')} bytes.`),
});
export type PlayerValues = z.input<typeof PlayerFormSchema>;

export function registrationValuesOf(settings: RegistrationSettings): RegistrationValues {
  return { isOpen: settings.isOpen };
}

export function playerValuesOf(settings: PlayerSettings): PlayerValues {
  return {
    ratingMinimumVotes: settings.ratingMinimumVotes,
    progressMaxBytes: settings.progressMaxBytes,
  };
}

/** The save body: every field of the group, from the version the form loaded (`null`: never saved). */
export function settingsBody(
  values: Record<string, unknown>,
  updatedAt: string | null,
): SaveSettingsBody {
  return { values, updatedAt };
}

/**
 * The settings routes name a field `values.ratingMinimumVotes`; the form calls it `ratingMinimumVotes`. A
 * `400` is given back with the form's names, so its messages land on the fields.
 */
export function withFormFieldNames(
  error: unknown,
  renames: Readonly<Record<string, string>> = {},
): unknown {
  if (!isApiError(error, 'VALIDATION_ERROR')) {
    return error;
  }
  const issues = z.array(ValidationIssueSchema).safeParse(error.details);
  if (!issues.success) {
    return error;
  }
  return new ApiError({
    status: error.status,
    code: error.code,
    message: error.message,
    requestId: error.requestId,
    details: issues.data.map((issue) => {
      const field = issue.path.replace(/^values\./, '');
      return { ...issue, path: renames[field] ?? field };
    }),
  });
}
