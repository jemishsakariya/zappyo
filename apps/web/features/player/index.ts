/** The game player on the website: the player frame with its stage, action bar and in-game ad breaks. */
export { GamePagePlayer, type GamePagePlayerProps } from './components/game-page-player';
export { PlayerFrame } from './components/player-frame';
export { PlayerActionBar, type PlayerActionBarProps } from './components/player-action-bar';
export type { PlayerFrameProps } from './components/player-frame';
export { AdBreakOverlay } from './components/ad-break-overlay';
export { usePlayerAds, type PlayerAds, type PlayerAdsHandle } from './components/use-player-ads';
export {
  AD_BREAK_CONTAINER_WAIT_MS,
  createAdBreakContainer,
  type AdBreakContainer,
} from './lib/ad-break-container';
export { createShowAdBreak, inGameConsentOf, type ShowAdBreak } from './lib/website-ad-breaks';
