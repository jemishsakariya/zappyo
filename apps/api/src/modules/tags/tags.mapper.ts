/** Turns tag rows into the admin contract (`AdminTag`). */
import type { AdminTag } from '@zappyo/validation';

import type { TagRow } from './tags.repository.js';

export function toAdminTag(row: TagRow): AdminTag {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    isVisible: row.isVisible,
    isIndexable: row.isIndexable,
    gamesCount: Number(row.gamesCount),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** What the audit log keeps of a tag. */
export function auditSnapshot(row: TagRow): Record<string, unknown> {
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    isVisible: row.isVisible,
    isIndexable: row.isIndexable,
  };
}
