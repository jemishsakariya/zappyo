/**
 * The preferences the website keeps for a logged-in player (kyp/backend/api-design.md, player-auth; decision
 * BE-0024). Visitors keep theirs in the browser; a player's follow the account to every device.
 */
import { z } from 'zod';

/** The website's colour theme (kyp/frontend/ui-ux-design-system.md: dark by default, light on request). */
export const PLAYER_THEMES = ['dark', 'light'] as const;
export const PlayerThemeSchema = z.enum(PLAYER_THEMES);

/** What a logged-in player can choose on the website. Every field has a default. */
export const PlayerPreferencesSchema = z.object({ theme: PlayerThemeSchema });

/** A change to the preferences: only the keys sent change. */
export const PlayerPreferencesChangeSchema = z.strictObject({ theme: PlayerThemeSchema }).partial();

export type PlayerPreferences = z.infer<typeof PlayerPreferencesSchema>;
export type PlayerPreferencesChange = z.infer<typeof PlayerPreferencesChangeSchema>;

export const DEFAULT_PLAYER_PREFERENCES: PlayerPreferences = { theme: 'dark' };

/**
 * The stored preferences on top of the defaults. A stored field that is unknown or no longer valid reads as
 * its default, so an old row never breaks a session.
 */
export function playerPreferencesOf(stored: unknown): PlayerPreferences {
  const preferences: PlayerPreferences = { ...DEFAULT_PLAYER_PREFERENCES };
  if (typeof stored !== 'object' || stored === null) {
    return preferences;
  }
  const theme = PlayerThemeSchema.safeParse(Reflect.get(stored, 'theme'));
  if (theme.success) {
    preferences.theme = theme.data;
  }
  return preferences;
}
