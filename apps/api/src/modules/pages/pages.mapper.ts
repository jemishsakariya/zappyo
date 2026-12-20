/** Turns page and revision rows into the admin contracts (P4-BE-06). */
import type {
  AdminPage,
  AdminPageSummary,
  PageRevision,
  PageRevisionSummary,
} from '@zappyo/validation';

import type {
  PageRow,
  PageSummaryRow,
  RevisionRow,
  RevisionSummaryRow,
} from './pages.repository.js';

export function toAdminPageSummary(row: PageSummaryRow): AdminPageSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    templateKey: row.templateKey,
    showInHeader: row.showInHeader,
    showInFooter: row.showInFooter,
    needsLegalReview: row.needsLegalReview,
    isIndexable: row.isIndexable,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    scheduledPublishAt: row.scheduledPublishAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
    updatedBy: row.updatedBy,
  };
}

export function toAdminPage(row: PageRow): AdminPage {
  return {
    ...toAdminPageSummary(row),
    contentJson: row.contentJson,
    contentHtml: row.contentHtml,
    revisionNumber: row.revisionNumber,
  };
}

export function toPageRevisionSummary(row: RevisionSummaryRow): PageRevisionSummary {
  return {
    id: row.id,
    revisionNumber: row.revisionNumber,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

export function toPageRevision(row: RevisionRow): PageRevision {
  return {
    ...toPageRevisionSummary(row),
    contentJson: row.contentJson,
    contentHtml: row.contentHtml,
  };
}

/** What the audit log keeps of a page: its settings, not its (possibly long) content. */
export function auditSnapshot(row: PageSummaryRow): Record<string, unknown> {
  return {
    slug: row.slug,
    title: row.title,
    status: row.status,
    showInHeader: row.showInHeader,
    showInFooter: row.showInFooter,
    needsLegalReview: row.needsLegalReview,
    isIndexable: row.isIndexable,
  };
}
