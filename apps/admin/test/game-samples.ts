import type { AdminGame, AdminGameListItem, ListGamesQuery } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/** Sample rows of the game table for the games tests. */

/** The id of Car Racing's primary category, Racing. */
export const RACING_CATEGORY_ID = '01900000-0000-7000-8000-0000000000a1';

export function sampleGame(overrides: Partial<AdminGameListItem> = {}): AdminGameListItem {
  const id = overrides.id ?? 'car-racing';
  return {
    id,
    gameKey: `key-${id}`,
    slug: id,
    title: 'Car Racing',
    status: 'DRAFT',
    integrationMethod: 'ZIP_UPLOAD',
    gameType: 'HTML5',
    primaryCategory: null,
    iconUrl: null,
    activeBuildVersion: null,
    latestBuildStatus: null,
    developerName: '',
    isFeatured: false,
    isDisabled: false,
    externalCheckFailures: 0,
    sortOrder: 0,
    playsCount: 0,
    publishedAt: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

/** A whole game as the API answers it: a new draft with nothing filled in yet. */
export function sampleAdminGame(overrides: Partial<AdminGame> = {}): AdminGame {
  return {
    id: '01900000-0000-7000-8000-0000000000b1',
    gameKey: 'k3x9qz',
    slug: 'car-racing',
    title: 'Car Racing',
    shortDescription: '',
    longDescriptionHtml: '',
    howToPlayHtml: '',
    featuresHtml: '',
    tipsHtml: '',
    additionalContentHtml: '',
    controls: [],
    status: 'DRAFT',
    integrationMethod: 'ZIP_UPLOAD',
    gameType: null,
    activeBuild: null,
    externalUrl: null,
    externalCheckStatus: null,
    externalCheckReason: null,
    externalCheckedAt: null,
    externalCheckFailures: 0,
    primaryCategoryId: null,
    categories: [],
    tags: [],
    media: [],
    developerName: '',
    developerWebsite: null,
    sourceSubmissionId: null,
    publisher: '',
    language: 'en',
    ageClassification: 'ALL_AGES',
    licenseInfo: '',
    isLicenseConfirmed: false,
    isFeatured: false,
    isAdsEnabled: true,
    isDisabled: false,
    supportedDevices: [],
    sortOrder: 0,
    releasedAt: null,
    publishedAt: null,
    scheduledPublishAt: null,
    contentUpdatedAt: null,
    playsCount: 0,
    likesCount: 0,
    dislikesCount: 0,
    favoritesCount: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

/** Car Racing (published, Unity, v3, 1,204 plays), Puzzle Box (draft, failed build), Space Run (disabled). */
export function sampleGames(): AdminGameListItem[] {
  return [
    sampleGame({
      id: 'car-racing',
      title: 'Car Racing',
      status: 'PUBLISHED',
      gameType: 'UNITY_WEBGL',
      primaryCategory: { id: RACING_CATEGORY_ID, slug: 'racing', name: 'Racing' },
      iconUrl: 'https://assets.example.test/icons/car-racing.webp',
      activeBuildVersion: 3,
      latestBuildStatus: 'READY',
      developerName: 'Fast Studio',
      playsCount: 1204,
    }),
    sampleGame({
      id: 'puzzle-box',
      title: 'Puzzle Box',
      gameType: null,
      latestBuildStatus: 'FAILED',
      playsCount: 1,
    }),
    sampleGame({ id: 'space-run', title: 'Space Run', status: 'HIDDEN', isDisabled: true }),
  ];
}

/** Answers a list request as the API would: the games matching the filters, one page of them. */
export function gamePage(
  games: readonly AdminGameListItem[],
  params: ListGamesQuery,
): ListResult<AdminGameListItem> {
  const q = params.q?.toLowerCase();
  const matching = games.filter(
    (game) =>
      (q === undefined || game.title.toLowerCase().includes(q)) &&
      (params.status === undefined || game.status === params.status) &&
      (params.categoryId === undefined || game.primaryCategory?.id === params.categoryId) &&
      (params.featured === undefined || game.isFeatured === (params.featured === 'true')),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}
