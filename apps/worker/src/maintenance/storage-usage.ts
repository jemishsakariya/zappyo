/**
 * The measurements `measure-storage-usage` saves (P7-BE-08): bucket sizes from storage, the biggest games
 * and the builds the retention rule will clean from `game_builds.total_size_bytes`, and the size of a local
 * folder. Each returns the shape of `StorageUsageSchema` (@zappyo/validation).
 */
import type { Dirent } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { DatabaseClient } from '@zappyo/database';
import type { BucketName, Storage } from '@zappyo/storage';
import {
  STORAGE_USAGE_MAX_ROWS,
  type StorageBucketUsage,
  type StorageGameUsage,
  type StorageInactiveBuild,
} from '@zappyo/validation';

const DAY_MS = 86_400_000;

/** One bucket's total size and object count, from listing every object in it. */
export async function measureBucket(
  storage: Pick<Storage, 'listObjects'>,
  bucket: BucketName,
  signal: AbortSignal,
): Promise<StorageBucketUsage> {
  let bytes = 0;
  let objectCount = 0;
  for await (const object of storage.listObjects(bucket, '')) {
    signal.throwIfAborted();
    bytes += object.size;
    objectCount += 1;
  }
  return { bucket, bytes, objectCount };
}

/**
 * The games whose builds take the most space: every `READY` build whose files are still stored, summed per
 * game (games in the bin included: their files are still there).
 */
export async function findBiggestGames(database: DatabaseClient): Promise<StorageGameUsage[]> {
  const rows = await database.$queryRaw<
    Array<{ id: string; title: string; slug: string; bytes: bigint; build_count: number }>
  >`
    SELECT g.id, g.title, g.slug,
           SUM(b.total_size_bytes)::bigint AS bytes, COUNT(*)::int AS build_count
    FROM game_builds b
    JOIN games g ON g.id = b.game_id
    WHERE b.status = 'READY' AND b.files_deleted_at IS NULL AND b.total_size_bytes IS NOT NULL
    GROUP BY g.id, g.title, g.slug
    ORDER BY bytes DESC, g.id ASC
    LIMIT ${STORAGE_USAGE_MAX_ROWS}`;
  return rows.map((row) => ({
    game: { id: row.id, title: row.title, slug: row.slug },
    bytes: Number(row.bytes),
    buildCount: row.build_count,
  }));
}

/** The build retention rule (settings group `games`). */
export interface BuildRetentionRule {
  keptInactiveBuilds: number;
  inactiveBuildMinAgeDays: number;
}

// A type, not an interface: Prisma's JSON columns take only types with an implicit index signature.
export type InactiveBuildsUsage = {
  builds: StorageInactiveBuild[];
  count: number;
  bytes: number;
};

/**
 * What the next `purge-inactive-builds` run will clean: `READY` builds with files, not active, beyond the
 * newest `keptInactiveBuilds` of their game and at least `inactiveBuildMinAgeDays` old, games in the bin
 * left out. The same rule as the API's purge (`findPurgeCandidates` in the game-builds repository).
 */
export async function findInactiveBuilds(
  database: DatabaseClient,
  rule: BuildRetentionRule,
  now: Date,
): Promise<InactiveBuildsUsage> {
  const createdBefore = new Date(now.getTime() - rule.inactiveBuildMinAgeDays * DAY_MS);
  const rows = await database.$queryRaw<
    Array<{
      id: string;
      game_id: string;
      title: string;
      slug: string;
      version_number: number;
      total_size_bytes: bigint | null;
      created_at: Date;
      total_count: number;
      total_bytes: bigint;
    }>
  >`
    WITH ranked AS (
      SELECT b.id, b.game_id, b.version_number, b.total_size_bytes, b.created_at,
             row_number() OVER (PARTITION BY b.game_id ORDER BY b.version_number DESC) AS place
      FROM game_builds b
      JOIN games owner ON owner.id = b.game_id AND owner.deleted_at IS NULL
      WHERE b.status = 'READY' AND b.files_deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM games g WHERE g.active_build_id = b.id)
    ), cleaned AS (
      SELECT * FROM ranked WHERE place > ${rule.keptInactiveBuilds} AND created_at < ${createdBefore}
    )
    SELECT c.id, c.game_id, g.title, g.slug, c.version_number, c.total_size_bytes, c.created_at,
           (SELECT COUNT(*)::int FROM cleaned) AS total_count,
           (SELECT COALESCE(SUM(total_size_bytes), 0)::bigint FROM cleaned) AS total_bytes
    FROM cleaned c
    JOIN games g ON g.id = c.game_id
    ORDER BY c.created_at ASC, c.id ASC
    LIMIT ${STORAGE_USAGE_MAX_ROWS}`;
  const [first] = rows;
  return {
    builds: rows.map((row) => ({
      id: row.id,
      game: { id: row.game_id, title: row.title, slug: row.slug },
      versionNumber: row.version_number,
      bytes: row.total_size_bytes === null ? null : Number(row.total_size_bytes),
      createdAt: row.created_at.toISOString(),
    })),
    count: first?.total_count ?? 0,
    bytes: first === undefined ? 0 : Number(first.total_bytes),
  };
}

/**
 * The size and file count of a local folder and everything in it. Links are not followed; a file removed
 * while it is counted (a build finishing) is skipped.
 */
export async function measureFolder(
  folder: string,
  signal: AbortSignal,
): Promise<{ bytes: number; fileCount: number }> {
  let bytes = 0;
  let fileCount = 0;
  for (const entry of await entriesOf(folder)) {
    signal.throwIfAborted();
    if (!entry.isFile()) {
      continue;
    }
    const size = await sizeOf(join(entry.parentPath, entry.name));
    if (size !== null) {
      bytes += size;
      fileCount += 1;
    }
  }
  return { bytes, fileCount };
}

async function entriesOf(folder: string): Promise<Dirent[]> {
  try {
    return await readdir(folder, { withFileTypes: true, recursive: true });
  } catch (error) {
    if (isMissing(error)) {
      return [];
    }
    throw error;
  }
}

async function sizeOf(path: string): Promise<number | null> {
  try {
    return (await lstat(path)).size;
  } catch (error) {
    if (isMissing(error)) {
      return null;
    }
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && Reflect.get(error, 'code') === 'ENOENT';
}
