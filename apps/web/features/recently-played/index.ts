/** The games this visitor played, kept on the device (FE-0005), a copy of the account's when logged in (FE-0026). */
export { ContinueCard, type ContinueCardProps } from './components/continue-card';
export { RecentlyPlayedList } from './components/recently-played-list';
export {
  RecentlyPlayedSection,
  type RecentlyPlayedSectionProps,
} from './components/recently-played-section';
export { useRecentlyPlayed, type RecentlyPlayed } from './hooks/use-recently-played';
export {
  clearPlays,
  playsSnapshot,
  recordPlay,
  replacePlays,
  setPlaysRemote,
  type PlaysRemote,
} from './lib/recently-played-store';
export {
  RECENTLY_PLAYED_MAX,
  RECENTLY_PLAYED_STORAGE_KEY,
  playsFromEntries,
  type Play,
} from './lib/recently-played-storage';
export {
  RECENTLY_PLAYED_HUE,
  RECENTLY_PLAYED_TAGLINE,
  RECENTLY_PLAYED_TITLE,
} from './lib/recently-played-page';
