import {
  GamesSettingsSchema,
  TrustedDomainSchema,
  type GamesSettings,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The Games settings form (P2-AD-26, settings group `games`): the trusted external domains, written one
 * per line, and the build retention numbers. The whole group is sent on every save, as the API replaces it.
 */

const MAX_DOMAINS = 200;

/** The lines of a text box that hold something, trimmed. */
function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * Trusted domains, one per line: each line is checked on its own, so the message says which one is wrong.
 * The value becomes the list the API takes, lowercased.
 */
export const DomainLinesSchema = z
  .string()
  .superRefine((text, context) => {
    const lines = linesOf(text);
    if (lines.length > MAX_DOMAINS) {
      context.addIssue({ code: 'custom', message: `Use at most ${MAX_DOMAINS} domains.` });
      return;
    }
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const domain = TrustedDomainSchema.safeParse(line);
      if (!domain.success) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: use a domain name such as gamezop.com, without https:// or a path.`,
        });
      } else if (seen.has(domain.data)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: ${domain.data} is there twice.`,
        });
      } else {
        seen.add(domain.data);
      }
    });
  })
  .transform((text) => linesOf(text).map((line) => line.toLowerCase()));

export const GamesSettingsFormSchema = z.object({
  trustedExternalDomains: DomainLinesSchema,
  keptInactiveBuilds: z
    .number({ message: 'Enter a number of versions.' })
    .int('Enter a whole number of versions.')
    .min(1, 'Keep at least 1 version.')
    .max(50, 'Keep at most 50 versions.'),
  inactiveBuildMinAgeDays: z
    .number({ message: 'Enter a number of days.' })
    .int('Enter a whole number of days.')
    .min(0, 'Use 0 days or more.')
    .max(365, 'Use at most 365 days.'),
});

export type GamesSettingsValues = z.input<typeof GamesSettingsFormSchema>;
export type GamesSettingsOutput = z.output<typeof GamesSettingsFormSchema>;

/** The group as the API answers it, its values checked with the group's own schema. */
export const GamesSettingsGroupSchema = z.object({
  values: GamesSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type GamesSettingsGroup = z.infer<typeof GamesSettingsGroupSchema>;

/** The form's values for the saved settings (the fields this screen edits). */
export function gamesSettingsValuesOf(
  settings: Pick<
    GamesSettings,
    'trustedExternalDomains' | 'keptInactiveBuilds' | 'inactiveBuildMinAgeDays'
  >,
): GamesSettingsValues {
  return {
    trustedExternalDomains: settings.trustedExternalDomains.join('\n'),
    keptInactiveBuilds: settings.keptInactiveBuilds,
    inactiveBuildMinAgeDays: settings.inactiveBuildMinAgeDays,
  };
}

/**
 * The save body: every field of the group, from the version the form loaded (`null`: never saved). The
 * player defaults are edited on their own screen (P7-AD-07) and are sent back as loaded: left out, the API
 * would store the defaults in their place.
 */
export function gamesSettingsBody(
  values: GamesSettingsOutput,
  loaded: Pick<GamesSettings, 'playerDefaults'>,
  updatedAt: string | null,
): SaveSettingsBody {
  return { values: { ...values, playerDefaults: loaded.playerDefaults }, updatedAt };
}
