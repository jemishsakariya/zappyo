/** Turns FAQ rows into the admin and public answers (packages/validation/src/faqs/faqs.schemas.ts). */
import type { AdminFaq, AdminFaqGroup, PublicFaqGroup } from '@zappyo/validation';

import type { JsonObject } from '../../common/audit/index.js';
import type { FaqGroupRow, FaqRow, PublicFaqGroupRow } from './faqs.repository.js';

export function toAdminFaq(row: FaqRow): AdminFaq {
  return {
    id: row.id,
    groupId: row.groupId,
    question: row.question,
    answerHtml: row.answerHtml,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminFaqGroup(row: FaqGroupRow): AdminFaqGroup {
  return {
    id: row.id,
    scope: row.scope,
    gameId: row.gameId,
    categoryId: row.categoryId,
    ownerName: row.game?.title ?? row.category?.name ?? null,
    title: row.title,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
    faqs: row.faqs.map(toAdminFaq),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPublicFaqGroup(row: PublicFaqGroupRow): PublicFaqGroup {
  return {
    title: row.title,
    faqs: row.faqs.map((faq) => ({ question: faq.question, answerHtml: faq.answerHtml })),
  };
}

/** What the audit log keeps of a group (its questions are logged on their own). */
export function groupAuditSnapshot(row: FaqGroupRow): JsonObject {
  return {
    scope: row.scope,
    gameId: row.gameId,
    categoryId: row.categoryId,
    title: row.title,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
  };
}

export function faqAuditSnapshot(row: FaqRow): JsonObject {
  return {
    groupId: row.groupId,
    question: row.question,
    answerHtml: row.answerHtml,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
  };
}
