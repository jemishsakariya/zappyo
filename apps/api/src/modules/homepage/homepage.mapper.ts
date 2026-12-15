/**
 * Turns homepage section rows into the admin shape. The public shape is built in homepage.public-service.ts,
 * which resolves each section to its content.
 */
import type { PublicUrls } from '@zappyo/storage';
import {
  parseHomepageSectionSettings,
  type AdminHomepageSection,
  type HomepageSectionType,
} from '@zappyo/validation';

import { toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { HomepageSectionRow, SectionGameRow } from './homepage.repository.js';

/** The stored settings with the type's defaults filled in; the stored value as is if it no longer fits. */
export function settingsOf(type: HomepageSectionType, stored: unknown): Record<string, unknown> {
  const parsed = parseHomepageSectionSettings(type, stored);
  if (parsed.success) {
    return parsed.data;
  }
  return typeof stored === 'object' && stored !== null && !Array.isArray(stored)
    ? Object.fromEntries(Object.entries(stored))
    : {};
}

export function toAdminHomepageSection(
  row: HomepageSectionRow,
  games: readonly SectionGameRow[],
  publicUrls: Pick<PublicUrls, 'media'>,
): AdminHomepageSection {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    type: row.type,
    settings: settingsOf(row.type, row.settings),
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
    games: games.map((game) => ({
      id: game.id,
      slug: game.slug,
      title: game.title,
      status: game.status,
      isVisibleToPlayers: game.isVisibleToPlayers,
      thumbnail: game.thumbnail === null ? null : toMediaAssetSummary(game.thumbnail, publicUrls),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** What the audit log keeps of a section. */
export function auditSnapshot(row: HomepageSectionRow): Record<string, unknown> {
  return {
    key: row.key,
    title: row.title,
    type: row.type,
    settings: row.settings,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
  };
}
