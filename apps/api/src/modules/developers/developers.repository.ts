/**
 * Database queries for developers (`developers`), with their submission and game counts. Methods that
 * change data take the caller's transaction. Deleted developers are never returned.
 */
import { sql, type DatabaseClient, type Transaction } from '@zappyo/database';
import type { DEVELOPER_SORT_FIELDS } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

/** One developer of the list, with what the table shows beside it. */
export interface DeveloperListRow {
  id: string;
  name: string;
  contactName: string;
  email: string;
  website: string | null;
  isEmailVerified: boolean;
  submissionsCount: number;
  gamesCount: number;
  lastSubmissionAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

async function findDetail(database: Database, developerId: string) {
  return database.developer.findFirst({
    where: { id: developerId, deletedAt: null },
    include: {
      submissions: {
        select: { id: true, gameTitle: true, status: true, createdAt: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      },
      games: {
        select: { id: true, title: true, slug: true, status: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      },
    },
  });
}

export type DeveloperRow = NonNullable<Awaited<ReturnType<typeof findDetail>>>;

export interface DeveloperFilter {
  q?: string | undefined;
  verified?: boolean | undefined;
  sort: { field: (typeof DEVELOPER_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

/** The fields an admin may change. */
export interface DeveloperChange {
  name?: string | undefined;
  contactName?: string | undefined;
  website?: string | null | undefined;
  internalNotes?: string | undefined;
}

export interface DevelopersRepository {
  list(
    filter: DeveloperFilter,
    window: PageWindow,
  ): Promise<{ items: DeveloperListRow[]; total: number }>;
  findById(database: Database, developerId: string): Promise<DeveloperRow | null>;
  /** Saves the change if the row still has `readUpdatedAt`; `false` when someone changed it first. */
  update(
    transaction: Transaction,
    developerId: string,
    change: DeveloperChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
}

/** `text` as a `LIKE` pattern that matches it anywhere, its own `%`, `_` and `\` taken literally. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

const SORT_COLUMNS = {
  name: sql`lower(d.name)`,
  createdAt: sql`d.created_at`,
  lastSubmissionAt: sql`last_submission_at`,
} as const;

interface ListSqlRow {
  id: string;
  name: string;
  contact_name: string;
  email: string;
  website: string | null;
  is_email_verified: boolean;
  submissions_count: number;
  games_count: number;
  last_submission_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function whereOf(filter: DeveloperFilter) {
  const none = sql``;
  const pattern = filter.q === undefined ? null : containsPattern(filter.q);
  return sql`
    WHERE d.deleted_at IS NULL
    ${
      pattern === null
        ? none
        : sql`AND (d.name ILIKE ${pattern} OR d.contact_name ILIKE ${pattern} OR d.email ILIKE ${pattern})`
    }
    ${filter.verified === undefined ? none : sql`AND d.is_email_verified = ${filter.verified}`}`;
}

export function createDevelopersRepository(database: DatabaseClient): DevelopersRepository {
  return {
    async list(filter, window) {
      const where = whereOf(filter);
      const order = SORT_COLUMNS[filter.sort.field];
      const direction = filter.sort.direction === 'asc' ? sql`ASC` : sql`DESC`;
      const [rows, counted] = await Promise.all([
        database.$queryRaw<ListSqlRow[]>(sql`
          SELECT d.id, d.name, d.contact_name, d.email, d.website, d.is_email_verified,
            d.created_at, d.updated_at,
            (SELECT count(*)::int FROM game_submissions s WHERE s.developer_id = d.id)
              AS submissions_count,
            (SELECT count(*)::int FROM games g WHERE g.developer_id = d.id) AS games_count,
            (SELECT max(s.created_at) FROM game_submissions s WHERE s.developer_id = d.id)
              AS last_submission_at
          FROM developers d
          ${where}
          ORDER BY ${order} ${direction} NULLS LAST, d.id ASC
          LIMIT ${window.take} OFFSET ${window.skip}`),
        database.$queryRaw<Array<{ total: bigint }>>(
          sql`SELECT count(*) AS total FROM developers d ${where}`,
        ),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          contactName: row.contact_name,
          email: row.email,
          website: row.website,
          isEmailVerified: row.is_email_verified,
          submissionsCount: row.submissions_count,
          gamesCount: row.games_count,
          lastSubmissionAt: row.last_submission_at,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
        total: Number(counted[0]?.total ?? 0),
      };
    },

    findById: findDetail,

    async update(transaction, developerId, change, readUpdatedAt, now) {
      const { count } = await transaction.developer.updateMany({
        where: { id: developerId, deletedAt: null, updatedAt: readUpdatedAt },
        data: {
          ...(change.name === undefined ? {} : { name: change.name }),
          ...(change.contactName === undefined ? {} : { contactName: change.contactName }),
          ...(change.website === undefined ? {} : { website: change.website }),
          ...(change.internalNotes === undefined ? {} : { internalNotes: change.internalNotes }),
          updatedAt: now,
        },
      });
      return count === 1;
    },
  };
}
