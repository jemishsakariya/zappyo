/**
 * Database queries for CMS pages and their revisions (P4-BE-06). Methods that change data take the caller's
 * transaction. Deleted pages are never returned; their revisions are deleted with them by a database trigger.
 */
import {
  jsonColumnValue,
  sql,
  type DatabaseClient,
  type JsonObject,
  type Transaction,
} from '@zappyo/database';
import type { ContentStatus, PAGE_SORT_FIELDS } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

/** The editor's document as stored: a JSON object, or nothing. */
export type ContentJson = JsonObject | null;

/** Who saved a revision, while that admin exists. */
export interface RevisionAuthor {
  id: string;
  displayName: string;
}

/** A page as the admin list shows it. */
export interface PageSummaryRow {
  id: string;
  slug: string;
  title: string;
  status: ContentStatus;
  templateKey: string;
  showInHeader: boolean;
  showInFooter: boolean;
  needsLegalReview: boolean;
  isIndexable: boolean;
  publishedAt: Date | null;
  scheduledPublishAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** The author of the latest revision. */
  updatedBy: RevisionAuthor | null;
}

/** A page with its content and the number of its latest revision. */
export interface PageRow extends PageSummaryRow {
  contentJson: ContentJson;
  contentHtml: string;
  revisionNumber: number;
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

/** What a revision keeps of a page. */
export interface RevisionContent {
  title: string;
  contentJson: ContentJson;
  contentHtml: string;
}

/** The fields an admin sets. */
export interface PageFields extends RevisionContent {
  slug: string;
  showInHeader: boolean;
  showInFooter: boolean;
  isIndexable: boolean;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type PageChange = {
  [Field in keyof PageFields]?: PageFields[Field] | undefined;
} & {
  status?: ContentStatus | undefined;
  needsLegalReview?: boolean | undefined;
  publishedAt?: Date | undefined;
  scheduledPublishAt?: Date | null | undefined;
};

export interface PageListFilter {
  q?: string | undefined;
  status?: ContentStatus | undefined;
  sort: { field: (typeof PAGE_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

const REVISION_ENTITY = 'CONTENT_PAGE';

const SUMMARY_SELECT = {
  id: true,
  slug: true,
  title: true,
  status: true,
  templateKey: true,
  showInHeader: true,
  showInFooter: true,
  needsLegalReview: true,
  isIndexable: true,
  publishedAt: true,
  scheduledPublishAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

const DETAIL_SELECT = { ...SUMMARY_SELECT, contentJson: true, contentHtml: true } as const;

const REVISION_SELECT = {
  id: true,
  revisionNumber: true,
  title: true,
  createdAt: true,
  createdByAdmin: { select: { id: true, displayName: true } },
} as const;

/** A stored document is always an object; anything else (an old or hand-made row) reads as none. */
function contentJsonOf(value: unknown): ContentJson {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

/** The fields of a change that are set; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf(change: PageChange) {
  const { contentJson, ...rest } = change;
  const defined = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  );
  return {
    ...defined,
    ...(contentJson === undefined ? {} : { contentJson: jsonColumnValue(contentJson) }),
  };
}

interface LatestRevisionRow {
  entity_id: string;
  revision_number: number;
  admin_id: string | null;
  display_name: string | null;
}

/** The latest revision of each page: its number and its author. */
async function latestRevisions(
  database: Database,
  pageIds: readonly string[],
): Promise<Map<string, { revisionNumber: number; author: RevisionAuthor | null }>> {
  if (pageIds.length === 0) {
    return new Map();
  }
  const rows = await database.$queryRaw<LatestRevisionRow[]>(sql`
    SELECT DISTINCT ON (r.entity_id)
      r.entity_id, r.revision_number, a.id AS admin_id, a.display_name
    FROM content_revisions r
    LEFT JOIN admin_users a ON a.id = r.created_by_admin_id
    WHERE r.entity_type = 'CONTENT_PAGE' AND r.entity_id = ANY(${[...pageIds]}::uuid[])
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
}

export interface PagesRepository {
  list(
    filter: PageListFilter,
    window: PageWindow,
  ): Promise<{ items: PageSummaryRow[]; total: number }>;
  findById(database: Database, pageId: string): Promise<PageRow | null>;
  /** A published page, for the public. */
  findPublishedBySlug(database: Database, slug: string): Promise<PageRow | null>;
  create(transaction: Transaction, fields: PageFields): Promise<{ id: string }>;
  /** Change the page if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    pageId: string,
    change: PageChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  softDelete(transaction: Transaction, pageId: string, now: Date): Promise<void>;
  /**
   * Save the page's content as its next revision. Call it after the page row was written in the same
   * transaction: that write locks the row, so two saves cannot take the same number.
   */
  addRevision(
    transaction: Transaction,
    pageId: string,
    content: RevisionContent,
    adminUserId: string,
  ): Promise<number>;
  listRevisions(
    pageId: string,
    window: PageWindow,
  ): Promise<{ items: RevisionSummaryRow[]; total: number }>;
  findRevision(database: Database, pageId: string, revisionId: string): Promise<RevisionRow | null>;
}

export function createPagesRepository(database: DatabaseClient): PagesRepository {
  async function withRevisionFacts<Row extends { id: string }>(
    client: Database,
    rows: readonly Row[],
  ): Promise<Array<Row & { updatedBy: RevisionAuthor | null; revisionNumber: number }>> {
    const latest = await latestRevisions(
      client,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      ...row,
      updatedBy: latest.get(row.id)?.author ?? null,
      revisionNumber: latest.get(row.id)?.revisionNumber ?? 1,
    }));
  }

  async function findOne(client: Database, where: object): Promise<PageRow | null> {
    const row = await client.contentPage.findFirst({
      where: { deletedAt: null, ...where },
      select: DETAIL_SELECT,
    });
    if (row === null) {
      return null;
    }
    const [withFacts] = await withRevisionFacts(client, [row]);
    return withFacts === undefined
      ? null
      : { ...withFacts, contentJson: contentJsonOf(withFacts.contentJson) };
  }

  return {
    async list({ q, status, sort }, window) {
      const where = {
        deletedAt: null,
        ...(status === undefined ? {} : { status }),
        ...(q === undefined
          ? {}
          : {
              OR: [
                { title: { contains: q, mode: 'insensitive' as const } },
                { slug: { contains: q.toLowerCase() } },
              ],
            }),
      };
      const [rows, total] = await Promise.all([
        database.contentPage.findMany({
          where,
          select: SUMMARY_SELECT,
          orderBy: [{ [sort.field]: sort.direction }, { id: 'asc' as const }],
          skip: window.skip,
          take: window.take,
        }),
        database.contentPage.count({ where }),
      ]);
      const items = (await withRevisionFacts(database, rows)).map(
        ({ revisionNumber: _revisionNumber, ...row }) => row,
      );
      return { items, total };
    },

    async findById(client, pageId) {
      return findOne(client, { id: pageId });
    },

    async findPublishedBySlug(client, slug) {
      return findOne(client, { slug, status: 'PUBLISHED', publishedAt: { not: null } });
    },

    async create(transaction, { contentJson, ...fields }) {
      return transaction.contentPage.create({
        data: { ...fields, contentJson: jsonColumnValue(contentJson) },
        select: { id: true },
      });
    },

    async update(transaction, pageId, change, readUpdatedAt, now) {
      const { count } = await transaction.contentPage.updateMany({
        where: { id: pageId, deletedAt: null, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async softDelete(transaction, pageId, now) {
      await transaction.contentPage.update({
        where: { id: pageId },
        data: { deletedAt: now },
      });
    },

    async addRevision(transaction, pageId, { title, contentJson, contentHtml }, adminUserId) {
      const latest = await transaction.contentRevision.aggregate({
        where: { entityType: REVISION_ENTITY, entityId: pageId },
        _max: { revisionNumber: true },
      });
      const revisionNumber = (latest._max.revisionNumber ?? 0) + 1;
      await transaction.contentRevision.create({
        data: {
          entityType: REVISION_ENTITY,
          entityId: pageId,
          revisionNumber,
          title,
          contentJson: jsonColumnValue(contentJson),
          contentHtml,
          createdByAdminId: adminUserId,
        },
      });
      return revisionNumber;
    },

    async listRevisions(pageId, window) {
      const where = { entityType: REVISION_ENTITY, entityId: pageId } as const;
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

    async findRevision(client, pageId, revisionId) {
      const row = await client.contentRevision.findFirst({
        where: { id: revisionId, entityType: REVISION_ENTITY, entityId: pageId },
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
