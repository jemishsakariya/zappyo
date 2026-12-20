/**
 * Database queries for CMS pages and their revisions (P4-BE-06). Methods that change data take the caller's
 * transaction. Pages in the bin are returned only by the bin's list and `findInBin` (P8-BE-15); they keep
 * their revisions and SEO fields until they are deleted for good (BE-0043).
 */
import { jsonColumnValue, type DatabaseClient, type Transaction } from '@zappyo/database';
import type { ContentStatus, PAGE_SORT_FIELDS } from '@zappyo/validation';

import {
  contentJsonOf,
  createRevisionStore,
  type ContentJson,
  type RevisionAuthor,
  type RevisionContent,
  type RevisionRow,
  type RevisionSummaryRow,
} from '../../common/content/revisions.js';
import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;
export type { ContentJson, RevisionContent, RevisionRow, RevisionSummaryRow };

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
  /** When it was moved to the bin; `null` when it is not in the bin. */
  deletedAt: Date | null;
  /** The author of the latest revision. */
  updatedBy: RevisionAuthor | null;
}

/** A page with its content and the number of its latest revision. */
export interface PageRow extends PageSummaryRow {
  contentJson: ContentJson;
  contentHtml: string;
  revisionNumber: number;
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
  /** `only`: the pages in the bin instead of the others. */
  deleted: 'exclude' | 'only';
  sort: { field: (typeof PAGE_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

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
  deletedAt: true,
} as const;

const DETAIL_SELECT = { ...SUMMARY_SELECT, contentJson: true, contentHtml: true } as const;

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
  /** A page in the bin, or `null` when there is none with this id there. */
  findInBin(database: Database, pageId: string): Promise<PageRow | null>;
  /** Whether a page not in the bin uses this slug. */
  isSlugTaken(database: Database, slug: string): Promise<boolean>;
  /** Takes a page out of the bin as a draft with no schedule (P8-BE-15). */
  restore(transaction: Transaction, pageId: string, now: Date): Promise<void>;
  /** Scheduled pages whose time has come, oldest first (P4-BE-09). */
  findDueScheduled(client: Database, now: Date, limit: number): Promise<string[]>;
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
  const revisions = createRevisionStore(database, 'CONTENT_PAGE');

  async function withRevisionFacts<Row extends { id: string }>(
    client: Database,
    rows: readonly Row[],
  ): Promise<Array<Row & { updatedBy: RevisionAuthor | null; revisionNumber: number }>> {
    const latest = await revisions.latest(
      client,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      ...row,
      updatedBy: latest.get(row.id)?.author ?? null,
      revisionNumber: latest.get(row.id)?.revisionNumber ?? 1,
    }));
  }

  /** One page; `where` may ask for one in the bin with `deletedAt: { not: null }`. */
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
    async list({ q, status, deleted, sort }, window) {
      const where = {
        deletedAt: deleted === 'only' ? { not: null } : null,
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

    async findDueScheduled(client, now, limit) {
      const rows = await client.contentPage.findMany({
        where: { status: 'SCHEDULED', scheduledPublishAt: { lte: now }, deletedAt: null },
        orderBy: [{ scheduledPublishAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async softDelete(transaction, pageId, now) {
      await transaction.contentPage.update({
        where: { id: pageId },
        // `updatedAt` too: the bin lists the newest moved first by it.
        data: { deletedAt: now, updatedAt: now },
      });
    },

    async findInBin(client, pageId) {
      return findOne(client, { id: pageId, deletedAt: { not: null } });
    },

    async isSlugTaken(client, slug) {
      return (await client.contentPage.count({ where: { slug, deletedAt: null } })) > 0;
    },

    async restore(transaction, pageId, now) {
      await transaction.contentPage.update({
        where: { id: pageId },
        data: { deletedAt: null, status: 'DRAFT', scheduledPublishAt: null, updatedAt: now },
      });
    },

    async addRevision(transaction, pageId, content, adminUserId) {
      return revisions.add(transaction, pageId, content, adminUserId);
    },

    async listRevisions(pageId, window) {
      return revisions.list(pageId, window);
    },

    async findRevision(client, pageId, revisionId) {
      return revisions.find(client, pageId, revisionId);
    },
  };
}
