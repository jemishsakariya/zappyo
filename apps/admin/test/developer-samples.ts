import type { AdminDeveloper, AdminDeveloperListItem } from '@zappyo/validation';

/** A developer as the list shows it (P6-AD-11). */
export function sampleDeveloperListItem(
  overrides: Partial<AdminDeveloperListItem> = {},
): AdminDeveloperListItem {
  return {
    id: 'developer-1',
    name: 'Pixel Forge',
    contactName: 'Ana Pixel',
    email: 'ana@pixelforge.test',
    website: 'https://pixelforge.test',
    isEmailVerified: true,
    submissionsCount: 2,
    gamesCount: 1,
    lastSubmissionAt: '2026-12-14T09:00:00.000Z',
    createdAt: '2026-11-02T09:00:00.000Z',
    updatedAt: '2026-12-14T09:00:00.000Z',
    ...overrides,
  };
}

/** A developer with their submissions, games and notes. */
export function sampleDeveloper(overrides: Partial<AdminDeveloper> = {}): AdminDeveloper {
  return {
    ...sampleDeveloperListItem(),
    emailVerifiedAt: '2026-11-02T09:05:00.000Z',
    internalNotes: 'Fast to answer. <b>Prefers</b> email.',
    submissions: [
      {
        id: 'submission-2',
        gameTitle: 'Rocket Run',
        status: 'PENDING_REVIEW',
        createdAt: '2026-12-14T09:00:00.000Z',
      },
      {
        id: 'submission-1',
        gameTitle: 'Moon Miner',
        status: 'CONVERTED_TO_DRAFT',
        createdAt: '2026-11-02T09:00:00.000Z',
      },
    ],
    games: [{ id: 'game-1', title: 'Moon Miner', slug: 'moon-miner', status: 'DRAFT' }],
    ...overrides,
  };
}
