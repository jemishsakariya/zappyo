/**
 * Database access for redirects (`url_redirects`, P4-BE-03), and the two writes other modules call inside
 * their own transaction when a public path moves or comes back:
 *
 * - `recordMovedPath(transaction, from, to)` — the slug of a published item changed, or an item was merged
 *   into another: an automatic 301 from the old path, and redirects that pointed at the old path now point
 *   at the new one.
 * - `releasePath(transaction, path)` — an item now has this path (created, renamed, restored): the automatic
 *   redirect from it goes, so the address shows the item again.
 * - `changePublicPath` — the two above for a slug change, by whether the public could see the item.
 *
 * Every write first takes one transaction lock, so two saves cannot build a chain or a loop between them.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import {
  matchPublicPath,
  type ListRedirectsQuery,
  type RedirectStatusCode,
} from '@zappyo/validation';

import { PUBLIC_GAME_WHERE, VISIBLE_CATALOGUE_WHERE } from '../../common/catalogue/public-games.js';
import { planRedirect, type RedirectPlan } from './redirects.rules.js';

type Database = DatabaseClient | Transaction;

const REDIRECT_SELECT = {
  id: true,
  fromPath: true,
  toPath: true,
  statusCode: true,
  isAutomatic: true,
  hitCount: true,
  lastHitAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** One stored redirect, as `REDIRECT_SELECT` reads it. */
export interface RedirectRow {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  isAutomatic: boolean;
  hitCount: bigint;
  lastHitAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

async function findRedirect(client: Database, id: string): Promise<RedirectRow | null> {
  return client.urlRedirect.findUnique({ where: { id }, select: REDIRECT_SELECT });
}

/** Serialises every redirect write until the transaction ends. */
export async function lockRedirects(transaction: Transaction): Promise<void> {
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zappyo:url-redirects'))`;
}

/**
 * A live item now has this path (created, renamed, restored): its automatic redirect goes, so the address
 * shows the item again. A manual redirect stays: an admin chose it, and the website asks for a redirect only
 * when it has no page to show.
 */
export async function releasePath(transaction: Transaction, path: string): Promise<void> {
  await lockRedirects(transaction);
  await transaction.urlRedirect.deleteMany({ where: { fromPath: path, isAutomatic: true } });
}

export async function recordMovedPath(
  transaction: Transaction,
  fromPath: string,
  toPath: string,
): Promise<void> {
  if (fromPath === toPath) {
    return;
  }
  await lockRedirects(transaction);
  // The item lives at `toPath` now: no redirect may start there, or the new one would chain through it.
  await transaction.urlRedirect.deleteMany({ where: { fromPath: toPath } });
  await transaction.urlRedirect.updateMany({ where: { toPath: fromPath }, data: { toPath } });
  await transaction.urlRedirect.upsert({
    where: { fromPath },
    create: { fromPath, toPath, statusCode: 301, isAutomatic: true },
    update: { toPath, statusCode: 301, isAutomatic: true },
  });
}

/**
 * An item's slug changed. One the public could see leaves a 301 from its old path behind
 * (`recordMovedPath`); any other only takes its new path (`releasePath`).
 */
export async function changePublicPath(
  transaction: Transaction,
  { oldPath, newPath, wasPublic }: { oldPath: string; newPath: string; wasPublic: boolean },
): Promise<void> {
  if (oldPath === newPath) {
    return;
  }
  if (wasPublic) {
    await recordMovedPath(transaction, oldPath, newPath);
  } else {
    await releasePath(transaction, newPath);
  }
}

/**
 * The plan for saving `fromPath` → `toPath` (`planRedirect`), read from the stored redirects it touches: the
 * chain that starts at `toPath` and the redirects that point at `fromPath`. `exceptId` is the redirect being
 * edited.
 */
export async function planStoredRedirect(
  transaction: Transaction,
  fromPath: string,
  toPath: string,
  exceptId: string | null,
): Promise<RedirectPlan> {
  const notEdited = exceptId === null ? {} : { id: { not: exceptId } };
  const targets = new Map<string, string>();
  let current = toPath;
  for (let step = 0; step < 20 && !targets.has(current); step += 1) {
    const next = await transaction.urlRedirect.findFirst({
      where: { fromPath: current, ...notEdited },
      select: { toPath: true },
    });
    if (next === null) {
      break;
    }
    targets.set(current, next.toPath);
    current = next.toPath;
  }
  const pointing = await transaction.urlRedirect.findMany({
    where: { toPath: fromPath, ...notEdited },
    select: { fromPath: true, toPath: true },
  });
  for (const row of pointing) {
    targets.set(row.fromPath, row.toPath);
  }
  return planRedirect(targets, fromPath, toPath);
}

/** Whether the website shows a page at this path now: a fixed page, or a public item. */
export async function isLivePath(client: Database, path: string): Promise<boolean> {
  const match = matchPublicPath(path);
  if (match === null) {
    return false;
  }
  const found = (row: object | null): boolean => row !== null;
  const select = { id: true } as const;
  switch (match.kind) {
    case 'fixed':
      return true;
    case 'game':
      return found(
        await client.game.findFirst({ where: { slug: match.slug, ...PUBLIC_GAME_WHERE }, select }),
      );
    case 'category':
      return found(
        await client.category.findFirst({
          where: { slug: match.slug, ...VISIBLE_CATALOGUE_WHERE },
          select,
        }),
      );
    case 'tag':
      return found(
        await client.tag.findFirst({
          where: { slug: match.slug, ...VISIBLE_CATALOGUE_WHERE },
          select,
        }),
      );
    case 'collection':
      return found(
        await client.collection.findFirst({
          where: { slug: match.slug, status: 'PUBLISHED', deletedAt: null },
          select,
        }),
      );
    case 'cmsPage':
      return found(
        await client.contentPage.findFirst({
          where: { slug: match.slug, status: 'PUBLISHED', deletedAt: null },
          select,
        }),
      );
    case 'blogPost':
      return found(
        await client.blogPost.findFirst({
          where: { slug: match.slug, status: 'PUBLISHED', deletedAt: null },
          select,
        }),
      );
    case 'blogCategory':
      return found(await client.blogCategory.findFirst({ where: { slug: match.slug }, select }));
  }
}

export interface RedirectValues {
  fromPath: string;
  toPath: string;
  statusCode: RedirectStatusCode;
}

export const redirectsRepository = {
  findById: findRedirect,

  async findByFromPath(client: Database, fromPath: string): Promise<RedirectRow | null> {
    return client.urlRedirect.findUnique({ where: { fromPath }, select: REDIRECT_SELECT });
  },

  async findPage(
    client: Database,
    { q, source }: Pick<ListRedirectsQuery, 'q' | 'source'>,
    window: { skip: number; take: number },
  ): Promise<{ items: RedirectRow[]; total: number }> {
    const where = {
      ...(source === undefined ? {} : { isAutomatic: source === 'automatic' }),
      ...(q === undefined
        ? {}
        : {
            OR: [
              { fromPath: { contains: q.toLowerCase() } },
              { toPath: { contains: q.toLowerCase() } },
            ],
          }),
    };
    const [items, total] = await Promise.all([
      client.urlRedirect.findMany({
        where,
        select: REDIRECT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: window.skip,
        take: window.take,
      }),
      client.urlRedirect.count({ where }),
    ]);
    return { items, total };
  },

  async repoint(
    transaction: Transaction,
    fromPaths: readonly string[],
    toPath: string,
  ): Promise<void> {
    if (fromPaths.length > 0) {
      await transaction.urlRedirect.updateMany({
        where: { fromPath: { in: [...fromPaths] } },
        data: { toPath },
      });
    }
  },

  async create(transaction: Transaction, values: RedirectValues): Promise<RedirectRow> {
    return transaction.urlRedirect.create({
      data: { ...values, isAutomatic: false },
      select: REDIRECT_SELECT,
    });
  },

  /** Saves only when the row still has `loadedUpdatedAt`; `null` when someone saved in between. */
  async update(
    transaction: Transaction,
    id: string,
    loadedUpdatedAt: Date,
    values: RedirectValues,
  ): Promise<RedirectRow | null> {
    const { count } = await transaction.urlRedirect.updateMany({
      where: { id, updatedAt: loadedUpdatedAt },
      data: { ...values, isAutomatic: false },
    });
    return count === 0 ? null : findRedirect(transaction, id);
  },

  async remove(transaction: Transaction, id: string): Promise<RedirectRow | null> {
    const row = await findRedirect(transaction, id);
    if (row !== null) {
      await transaction.urlRedirect.delete({ where: { id } });
    }
    return row;
  },

  /** The redirect from a path, as the public lookup needs it. */
  async findTarget(
    client: Database,
    fromPath: string,
  ): Promise<{ id: string; toPath: string; statusCode: number } | null> {
    return client.urlRedirect.findUnique({
      where: { fromPath },
      select: { id: true, toPath: true, statusCode: true },
    });
  },

  async countHit(client: Database, id: string, at: Date): Promise<void> {
    await client.urlRedirect.updateMany({
      where: { id },
      data: { hitCount: { increment: 1 }, lastHitAt: at },
    });
  },
};
