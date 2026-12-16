/** Turns developer rows into the admin contracts. */
import type { AdminDeveloper, AdminDeveloperListItem } from '@zappyo/validation';

import type { DeveloperListRow, DeveloperRow } from './developers.repository.js';

export function toAdminDeveloperListItem(row: DeveloperListRow): AdminDeveloperListItem {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contactName,
    email: row.email,
    website: row.website,
    isEmailVerified: row.isEmailVerified,
    submissionsCount: row.submissionsCount,
    gamesCount: row.gamesCount,
    lastSubmissionAt: row.lastSubmissionAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminDeveloper(row: DeveloperRow): AdminDeveloper {
  const [latest] = row.submissions;
  return {
    ...toAdminDeveloperListItem({
      ...row,
      submissionsCount: row.submissions.length,
      gamesCount: row.games.length,
      lastSubmissionAt: latest?.createdAt ?? null,
    }),
    emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
    internalNotes: row.internalNotes,
    submissions: row.submissions.map((submission) => ({
      id: submission.id,
      gameTitle: submission.gameTitle,
      status: submission.status,
      createdAt: submission.createdAt.toISOString(),
    })),
    games: row.games,
  };
}
