/**
 * The game catalogue: tiles, cards and grids, sections, and the helpers for lists. Client components import
 * this file, so nothing here may read server-only code (config, services): server page parts that do live
 * in a feature of their own, such as `fixed-lists`.
 */
export { CategoryCard, gamesCountLabel, type CategoryCardProps } from './components/category-card';
export { ContentPanel, type ContentPanelProps } from './components/content-panel';
export { HorizontalStrip, type HorizontalStripProps } from './components/horizontal-strip';
export { SectionHeader, type SectionHeaderProps } from './components/section-header';
export { TagPills, type TagPillsProps } from './components/tag-pills';
export { GameArt, type GameArtProps } from './components/game-art';
export { GameBadge, type GameBadgeProps } from './components/game-badge';
export { GameCard, type GameCardProps, type GameCardVariant } from './components/game-card';
export {
  DEFAULT_TILE_SIZE_PX,
  GameGrid,
  TileGrid,
  type GameGridProps,
  type TileGridProps,
} from './components/game-grids';
export { GameRating, type GameRatingProps } from './components/game-rating';
export { GameCardSkeleton, GameGridSkeleton, TileGridSkeleton } from './components/game-skeletons';
export { GameTile, type GameTileProps, type GameTileSize } from './components/game-tile';
export { HeartMarker } from './components/heart-marker';
export { HeroSideTile, type HeroSideTileProps } from './components/hero-side-tile';
export { ListBanner, type ListBannerProps } from './components/list-banner';
export { AD_SLOT_MIN_GAMES, ListPage, type ListPageProps } from './components/list-page';
export {
  CATEGORY_TAG_PILLS,
  categoryBreadcrumb,
  categoryTagline,
  categoryTitle,
  hasRichText,
} from './lib/category-page';
export {
  formatCompactCount,
  formatCount,
  formatDate,
  formatRelativeDate,
  SITE_LOCALE,
} from './lib/format';
export {
  isBeyondLastPage,
  parseListQuery,
  parsePage,
  parseSort,
  type SearchParams,
} from './lib/list-query';
export { FIXED_LISTS, type FixedList, type FixedListKey } from './lib/fixed-lists';
export {
  COLLECTION_HUE,
  collectionTagline,
  TAG_HUE,
  tagTagline,
  tagTitle,
} from './lib/tag-and-collection-pages';
export { LIST_PAGE_SIZE } from './lib/list-page-size';
export { mediaImageLoader } from './lib/media-image-loader';
export { SORT_LABELS, sortOptions } from './lib/sort-options';
