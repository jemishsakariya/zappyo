/**
 * Games: the game table with its filters, bulk actions and manual order (P2-AD-09), the create form
 * (P2-AD-10), the game editor's shell with its first tabs (P2-AD-11), the Basic tab (P2-AD-12), the Media tab
 * (P2-AD-13), the Game configuration tab (P2-AD-14), the Content tab (P2-AD-15) and the Builds tab with the
 * build upload (P2-AD-16), with the newest build's status panel and the build detail page (P2-AD-17), the
 * version history (P2-AD-18), a build's private preview (P2-AD-19), and the Publication tab with the publish
 * checklist and the status actions (P2-AD-21); duplicate, the bin and restore (P2-AD-22); the SEO tab
 * (P4-AD-02); the Advertising tab (P5-AD-07).
 */
export { gameKeys } from './api/games.queries';
export { GameAdvertisingTab } from './components/game-ads-form';
export { GameBasicTab } from './components/game-basic-form';
export { GameMediaTab } from './components/game-media-form';
export { NewGameScreen } from './components/create-game-form';
export { GameEditorShell, useGameEditor } from './components/game-editor-shell';
export { GameConfigurationTab } from './components/game-configuration-form';
export { GameContentTab } from './components/game-content-form';
export { GameBuildDetailTab } from './components/game-build-detail-tab';
export { GameBuildPreviewTab } from './components/game-build-preview-tab';
export { GameBuildsTab } from './components/game-builds-tab';
export { GamePublicationTab } from './components/game-publication-tab';
export { GameSeoTab } from './components/game-seo-tab';
export { GamesBinScreen } from './components/games-bin-screen';
export { GamesScreen } from './components/games-screen';
export { firstTab } from './lib/editor-tabs';
