/**
 * One game: turning the public game resource into what the player needs, and the game page's blocks. The
 * info panel reads the server configuration (rich text), so only server components import this file.
 */
export { CrossOriginIsolatedPage } from './components/cross-origin-isolated-page';
export { GameActions, type GameActionsProps } from './components/game-actions';
export { GameInfoPanel, type GameInfoPanelProps } from './components/game-info-panel';
export {
  POPULAR_STRIP_SIZE,
  PopularStrip,
  type PopularStripProps,
} from './components/popular-strip';
export { RelatedPanel, type RelatedPanelProps } from './components/related-panel';
export { toPlayableGame } from './lib/playable-game';
