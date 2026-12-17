import {
  AspectRatioSchema,
  GAME_ORIENTATIONS,
  LOADING_TIMEOUT_SECONDS,
  type GameOrientation,
  type GamesSettings,
  type PlayerDefaults,
  type SaveSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

import type { FieldOption } from '@/components/form';

import { wholeNumber } from './settings-form';

/*
 * The Player defaults screen (P7-AD-07; decision 0030 section 7): how the player treats a game whose own
 * configuration does not say otherwise. The values are `games.playerDefaults`, so a save sends the rest of
 * the `games` group back as it was loaded: the API replaces the whole group.
 */

const ORIENTATION_LABELS: Record<GameOrientation, string> = {
  ANY: 'Either way',
  LANDSCAPE: 'Landscape',
  PORTRAIT: 'Portrait',
};

export const ORIENTATION_OPTIONS: readonly FieldOption[] = GAME_ORIENTATIONS.map((orientation) => ({
  value: orientation,
  label: ORIENTATION_LABELS[orientation],
}));

export const PlayerDefaultsFormSchema = z.object({
  aspectRatio: z.string().trim().pipe(AspectRatioSchema),
  orientation: z.enum(GAME_ORIENTATIONS),
  isFullscreenAllowed: z.boolean(),
  loadingTimeoutSeconds: wholeNumber(
    'seconds',
    LOADING_TIMEOUT_SECONDS.min,
    LOADING_TIMEOUT_SECONDS.max,
  ),
});
export type PlayerDefaultsValues = z.input<typeof PlayerDefaultsFormSchema>;
export type PlayerDefaultsOutput = z.output<typeof PlayerDefaultsFormSchema>;

export function playerDefaultsValuesOf(settings: GamesSettings): PlayerDefaultsValues {
  return { ...settings.playerDefaults };
}

/** The save body: the loaded `games` group with the new player defaults. */
export function playerDefaultsBody(
  loaded: GamesSettings,
  playerDefaults: PlayerDefaults,
  updatedAt: string | null,
): SaveSettingsBody {
  return { values: { ...loaded, playerDefaults }, updatedAt };
}
