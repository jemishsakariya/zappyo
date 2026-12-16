/** A public ads configuration with in-game ads on, for the in-game ad tests. */
import { ADS_OFF_CONFIG, type PublicAdsConfig } from '@zappyo/validation';

export const IN_GAME_CONFIG: PublicAdsConfig = {
  ...ADS_OFF_CONFIG,
  isEnabled: true,
  inGame: {
    formats: ['INTERSTITIAL', 'REWARDED'],
    provider: 'h5_games_ads',
    preGameAdsEnabled: true,
    midGameAdsEnabled: true,
    interstitialMinSeconds: 180,
    interstitialMaxPerSession: 6,
  },
};

/** The configuration with some in-game fields changed. */
export function inGameConfig(
  changes: Partial<PublicAdsConfig['inGame']> = {},
  rest: Partial<Omit<PublicAdsConfig, 'inGame'>> = {},
): PublicAdsConfig {
  return { ...IN_GAME_CONFIG, ...rest, inGame: { ...IN_GAME_CONFIG.inGame, ...changes } };
}
