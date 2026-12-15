/** The visitor's favorite games, kept on the device (FE-0005), a copy of the account's when logged in (FE-0026). */
export { FavoriteButton, type FavoriteButtonProps } from './components/favorite-button';
export { FavoritesCount } from './components/favorites-count';
export { FavoritesList } from './components/favorites-list';
export { FavoritesSection, type FavoritesSectionProps } from './components/favorites-section';
export { FavoriteMarker, type FavoriteMarkerProps } from './components/favorite-marker';
export { favoriteMarkerFor } from './components/favorite-marker-for';
export { useFavorites, type Favorites } from './hooks/use-favorites';
export {
  FAVORITES_LIMIT,
  FAVORITES_STORAGE_KEY,
  favoriteSyncParts,
  withChangesSince,
} from './lib/favorites-storage';
export {
  clearFavorites,
  favoritesSnapshot,
  replaceFavorites,
  saveFavorite,
  setFavoritesRemote,
  type FavoritesRemote,
} from './lib/favorites-store';
export { FAVORITES_HUE, FAVORITES_TAGLINE, FAVORITES_TITLE } from './lib/favorites-page';
