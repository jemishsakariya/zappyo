/**
 * `GET /v1/admin/inbox-counts` (decision 0028 section 9; P6-AD-08): what waits for staff, for the sidebar
 * badges and the dashboard card. Each count matches the default filter of its list, and is `null` for an
 * admin who may not open that list, so nothing is counted that the caller could not see.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { InboxCounts, PermissionKey } from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';

/**
 * Submissions waiting for a review: the one count behind `submissionsPendingReview` here and the
 * dashboard's `pendingSubmissions` (P7-BE-08).
 */
export async function countSubmissionsPendingReview(database: DatabaseClient): Promise<number> {
  return database.gameSubmission.count({ where: { status: 'PENDING_REVIEW' } });
}

export interface InboxService {
  counts(actor: AdminSessionContext): Promise<InboxCounts>;
}

export interface InboxServiceDependencies {
  database: DatabaseClient;
  /** Contact messages in `NEW` or `IN_PROGRESS`. */
  countOpenContact: () => Promise<number>;
  /** Game reports in `NEW` or `IN_PROGRESS`. */
  countOpenGameReports: () => Promise<number>;
}

export function createInboxService({
  database,
  countOpenContact,
  countOpenGameReports,
}: InboxServiceDependencies): InboxService {
  return {
    async counts(actor) {
      const may = (permission: PermissionKey): boolean => actor.permissions.includes(permission);
      const countIf = async (
        permission: PermissionKey,
        count: () => Promise<number>,
      ): Promise<number | null> => (may(permission) ? count() : null);
      const [submissionsPendingReview, contactOpen, gameReportsOpen] = await Promise.all([
        countIf('submissions.view', async () => countSubmissionsPendingReview(database)),
        countIf('contact.manage', countOpenContact),
        countIf('reports.manage', countOpenGameReports),
      ]);
      return { submissionsPendingReview, contactOpen, gameReportsOpen };
    },
  };
}
