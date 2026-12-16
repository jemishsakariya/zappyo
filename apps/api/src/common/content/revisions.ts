/**
 * The revision history shared by CMS pages and blog posts (P4-BE-06, P4-BE-08). Every save keeps the title
 * and content as the item's next revision in `content_revisions`; a database trigger deletes them with the
 * item. Methods that change data take the caller's transaction.
 */
import {
  jsonColumnValue,
  sql,
  type DatabaseClient,
  type JsonObject,
  type Transaction,
} from '@zappyo/database';
import type { ContentRevisionEntityType } from '@zappyo/validation';

import type { PageWindow } from '../http/paginate.js';

type Database = DatabaseClient | Transaction;

/** The editor's document as stored: a JSON object, or nothing. */
export type ContentJson = JsonObject | null;

/** Who saved a revision, while that admin exists. */
export interface RevisionAuthor {
  id: string;
  displayName: string;
}

export interface RevisionSummaryRow {
  id: string;
  revisionNumber: number;
  title: string;
  createdAt: Date;
  createdBy: RevisionAuthor | null;
}

export interface RevisionRow extends RevisionSummaryRow {
  contentJson: ContentJson;
  contentHtml: string;
}

/** What a revision keeps of an item. */
export interface RevisionContent {
  title: string;
  contentJson: ContentJson;
  contentHtml: string;
}

/** The latest revision of an item: its number and author. */
export interface LatestRevision {
  revisionNumber: number;
  author: RevisionAuthor | null;
}

/** A stored document is always an object; anything else (an old or hand-made row) reads as none. */
export function contentJsonOf(value: unknown): ContentJson {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

const REVISION_SELECT = {
  id: true,
  revisionNumber: true,
  title: true,
  createdAt: true,
  createdByAdmin: { select: { id: true, displayName: true } },
} as const;

interface LatestRevisionSqlRow {
  entity_id: string;
  revision_number: number;
  admin_id: string | null;
  display_name: string | null;
}

export interface RevisionStore {
  /** The latest revision of each of these items. */
  latest(client: Database, entityIds: readonly string[]): Promise<Map<string, LatestRevision>>;
  /**
   * Save the item's content as its next revision. Call it after the item's row was written in the same
   * transaction: that write locks the row, so two saves cannot take the same number.
   */
  add(
    transaction: Transaction,
    entityId: string,
    content: RevisionContent,
    adminUserId: string,
  ): Promise<number>;
  /** Newest first. */
  list(
    entityId: string,
    window: PageWindow,
  ): Promise<{ items: RevisionSummaryRow[]; total: number }>;
  find(client: Database, entityId: string, revisionId: string): Promise<RevisionRow | null>;
}

export function createRevisionStore(
  database: DatabaseClient,
  entityType: ContentRevisionEntityType,
): RevisionStore {
  return {
    async latest(client, entityIds) {
      if (entityIds.length === 0) {
        return new Map();
      }
      const rows = await client.$queryRaw<LatestRevisionSqlRow[]>(sql`
        SELECT DISTINCT ON (r.entity_id)
          r.entity_id, r.revision_number, a.id AS admin_id, a.display_name
        FROM content_revisions r
        LEFT JOIN admin_users a ON a.id = r.created_by_admin_id
        WHERE r.entity_type = ${entityType}::content_revision_entity_type
          AND r.entity_id = ANY(${[...entityIds]}::uuid[])
        ORDER BY r.entity_id, r.revision_number DESC`);
      return new Map(
        rows.map((row) => [
          row.entity_id,
          {
            revisionNumber: row.revision_number,
            author:
              row.admin_id === null || row.display_name === null
                ? null
                : { id: row.admin_id, displayName: row.display_name },
          },
        ]),
      );
    },

    async add(transaction, entityId, { title, contentJson, contentHtml }, adminUserId) {
      const latest = await transaction.contentRevision.aggregate({
        where: { entityType, entityId },
        _max: { revisionNumber: true },
      });
      const revisionNumber = (latest._max.revisionNumber ?? 0) + 1;
      await transaction.contentRevision.create({
        data: {
          entityType,
          entityId,
          revisionNumber,
          title,
          contentJson: jsonColumnValue(contentJson),
          contentHtml,
          createdByAdminId: adminUserId,
        },
      });
      return revisionNumber;
    },

    async list(entityId, window) {
      const where = { entityType, entityId };
      const [rows, total] = await Promise.all([
        database.contentRevision.findMany({
          where,
          select: REVISION_SELECT,
          orderBy: { revisionNumber: 'desc' },
          skip: window.skip,
          take: window.take,
        }),
        database.contentRevision.count({ where }),
      ]);
      return {
        items: rows.map(({ createdByAdmin, ...row }) => ({ ...row, createdBy: createdByAdmin })),
        total,
      };
    },

    async find(client, entityId, revisionId) {
      const row = await client.contentRevision.findFirst({
        where: { id: revisionId, entityType, entityId },
        select: { ...REVISION_SELECT, contentJson: true, contentHtml: true },
      });
      if (row === null) {
        return null;
      }
      const { createdByAdmin, contentJson, ...rest } = row;
      return { ...rest, contentJson: contentJsonOf(contentJson), createdBy: createdByAdmin };
    },
  };
}
