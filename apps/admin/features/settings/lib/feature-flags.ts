import { FEATURE_FLAGS, type FeatureFlag, type SaveSettingsBody } from '@zappyo/validation';
import { z } from 'zod';

/*
 * The Feature flags screen (P7-AD-08, settings group `features`; decision 0030 section 7): a switched-off
 * feature is hidden on the website and its API routes refuse. The group is read as any record of values, so
 * a flag this panel does not know yet (a newer API) still shows, read only, instead of breaking the screen.
 */

export const FeaturesSettingsGroupSchema = z.object({
  values: z.record(z.string(), z.unknown()),
  updatedAt: z.iso.datetime().nullable(),
});
export type FeaturesSettingsGroup = z.infer<typeof FeaturesSettingsGroupSchema>;

/** What each known flag controls, in words for the screen. */
export const FLAG_TEXT: Record<FeatureFlag, { label: string; description: string }> = {
  ratings: {
    label: 'Ratings',
    description:
      'Players can rate games with a thumbs up or down, and game pages show the rating. Off: no rating is shown or taken.',
  },
  favorites: {
    label: 'Favourites',
    description:
      'Players can save games to their favourites and open their favourites page. Off: the heart button and the page are hidden.',
  },
  gameReports: {
    label: 'Game reports',
    description:
      'Players can report a broken or inappropriate game from its page. Off: the Report button is hidden and no report is taken.',
  },
};

export type FlagRow = {
  key: string;
  label: string;
  description: string;
  /** `null` when the stored value is not on or off. */
  isOn: boolean | null;
  /** A flag this panel knows: only these can be switched here. */
  isKnown: boolean;
};

function isKnownFlag(key: string): key is FeatureFlag {
  return FEATURE_FLAGS.some((flag) => flag === key);
}

/** The known flags in their order, then any other value the API sent, by name. */
export function flagRowsOf(values: Readonly<Record<string, unknown>>): FlagRow[] {
  const known = FEATURE_FLAGS.map((flag) => {
    const value = values[flag];
    return {
      key: flag,
      ...FLAG_TEXT[flag],
      isOn: typeof value === 'boolean' ? value : null,
      isKnown: true,
    };
  });
  const unknown = Object.keys(values)
    .filter((key) => !isKnownFlag(key))
    .sort()
    .map((key) => {
      const value = values[key];
      return {
        key,
        label: key,
        description: 'This panel does not know this flag yet. It is shown as stored.',
        isOn: typeof value === 'boolean' ? value : null,
        isKnown: false,
      };
    });
  return [...known, ...unknown];
}

/** The save body: every stored value, with one flag switched. */
export function switchFlagBody(
  loaded: FeaturesSettingsGroup,
  flag: string,
  isOn: boolean,
): SaveSettingsBody {
  return { values: { ...loaded.values, [flag]: isOn }, updatedAt: loaded.updatedAt };
}
