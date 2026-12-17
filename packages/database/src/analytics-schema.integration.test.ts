/**
 * P7-BE-01: the analytics tables (kyp/backend/database-design.md section 10, decision BE-0032). The raw events
 * table is partitioned by day in the `analytics` schema, outside the Prisma models; the daily summaries are
 * Prisma models. Also checks that a database built from the migrations matches `schema.prisma` exactly, so
 * the hand-written schema never shows up as drift.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from './client.js';
import { isUniqueConstraintError } from './errors.js';
import { createIsolatedDatabase, type IsolatedDatabase } from './testing/index.js';

const run = promisify(execFile);
const PACKAGE_ROOT = path.resolve(import.meta.dirname, '..');
const PRISMA_CLI = createRequire(import.meta.url).resolve('prisma/build/index.js');

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

/** Wait for a promise to fail and return the error, so the test can look at it. */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the database to refuse the change, but it was accepted.');
}

async function createPartitions(firstDay: string, dayCount: number): Promise<number> {
  const [row] = await database.$queryRaw<{ created: number }[]>`
    SELECT analytics.create_event_partitions(${firstDay}::date, ${dayCount}::int) AS created`;
  return row?.created ?? -1;
}

async function partitionDays(): Promise<string[]> {
  const rows = await database.$queryRaw<{ day: string }[]>`
    SELECT to_char(day, 'YYYY-MM-DD') AS day FROM analytics.event_partition_days() AS day`;
  return rows.map((row) => row.day);
}

/** Insert one raw event and return the partition PostgreSQL put it in. */
async function insertEvent(occurredAt: string): Promise<string> {
  const id = randomUUID();
  await database.$executeRaw`
    INSERT INTO analytics.analytics_events
      (id, occurred_at, received_at, event_name, visitor_hash, game_id, category_id, device, country,
       traffic_source, is_suspected_bot, properties)
    VALUES (${id}::uuid, ${occurredAt}::timestamptz, now(), 'page_view', NULL, NULL, NULL, 'DESKTOP',
      'UNKNOWN', 'DIRECT', false, '{}'::jsonb)`;
  const [row] = await database.$queryRaw<{ partition: string }[]>`
    SELECT tableoid::regclass::text AS partition FROM analytics.analytics_events WHERE id = ${id}::uuid`;
  return row?.partition ?? '';
}

describe('analytics_events partitions', () => {
  it('creates the partitions of the days asked for once; a second call creates none', async () => {
    expect(await createPartitions('2030-01-30', 3)).toBe(3);
    expect(await createPartitions('2030-01-30', 5)).toBe(2);
    expect(await createPartitions('2030-01-30', 5)).toBe(0);
    expect(await partitionDays()).toEqual(
      expect.arrayContaining([
        '2030-01-30',
        '2030-01-31',
        '2030-02-01',
        '2030-02-02',
        '2030-02-03',
      ]),
    );
  });

  it('puts each event in the partition of its UTC day, so next month works once its days exist', async () => {
    await createPartitions('2030-02-28', 2);
    expect(await insertEvent('2030-02-28T23:59:59.999Z')).toBe(
      'analytics.analytics_events_20300228',
    );
    expect(await insertEvent('2030-03-01T00:00:00.000Z')).toBe(
      'analytics.analytics_events_20300301',
    );
    // A time in another zone is placed by its UTC day.
    expect(await insertEvent('2030-03-01T01:30:00+02:00')).toBe(
      'analytics.analytics_events_20300228',
    );
  });

  it('refuses an event for a day without a partition (there is no catch-all partition)', async () => {
    const error = await failureOf(insertEvent('2041-06-01T12:00:00Z'));
    expect(String(error)).toMatch(/no partition/i);
  });

  it('has partitions from the day before the migration to a week after it', async () => {
    const days = await partitionDays();
    const today = new Date().toISOString().slice(0, 10);
    expect(days).toContain(today);
  });

  it('drops a day whole, events included, and says so only the first time', async () => {
    await createPartitions('2031-05-05', 1);
    await insertEvent('2031-05-05T10:00:00Z');
    const dropped = async () =>
      (
        await database.$queryRaw<{ dropped: boolean }[]>`
          SELECT analytics.drop_event_partition('2031-05-05'::date) AS dropped`
      )[0]?.dropped;
    expect(await dropped()).toBe(true);
    expect(await dropped()).toBe(false);
    expect(await partitionDays()).not.toContain('2031-05-05');
  });

  it('refuses values outside the closed lists and a visitor hash that is not a hash', async () => {
    await createPartitions('2031-06-01', 1);
    const insertWith = (device: string, visitorHash: string | null) => database.$executeRaw`
      INSERT INTO analytics.analytics_events
        (id, occurred_at, received_at, event_name, visitor_hash, device, country, traffic_source,
         is_suspected_bot, properties)
      VALUES (${randomUUID()}::uuid, '2031-06-01T10:00:00Z', now(), 'page_view', ${visitorHash}, ${device},
        'UNKNOWN', 'DIRECT', false, '{}'::jsonb)`;
    expect(String(await failureOf(insertWith('PHONE', null)))).toMatch(/device_check/);
    expect(String(await failureOf(insertWith('DESKTOP', '192.168.0.1')))).toMatch(
      /visitor_hash_check/,
    );
    await expect(insertWith('MOBILE', 'a'.repeat(64))).resolves.toBe(1);
  });
});

describe('daily summary tables', () => {
  async function createGame() {
    return database.game.create({
      data: {
        gameKey: `k${randomUUID().replaceAll('-', '').slice(0, 12)}`,
        slug: `stats-${randomUUID().slice(0, 8)}`,
        title: 'Stats game',
        integrationMethod: 'ZIP_UPLOAD',
      },
    });
  }

  it('keeps one row per date, game, device, country and traffic source', async () => {
    const game = await createGame();
    const row = {
      statDate: new Date('2030-01-01'),
      gameId: game.id,
      device: 'DESKTOP' as const,
      country: 'DE',
      trafficSource: 'DIRECT' as const,
      pageViews: 3,
    };
    await database.gameDailyStatistic.create({ data: row });
    await database.gameDailyStatistic.create({ data: { ...row, country: 'OTHER' } });
    expect(
      isUniqueConstraintError(await failureOf(database.gameDailyStatistic.create({ data: row }))),
    ).toBe(true);
  });

  it('keeps one site row per date and dimensions and one search row per date and text', async () => {
    const site = {
      statDate: new Date('2030-01-01'),
      device: 'MOBILE' as const,
      country: 'UNKNOWN',
      trafficSource: 'SOCIAL' as const,
    };
    await database.siteDailyStatistic.create({ data: site });
    expect(
      isUniqueConstraintError(await failureOf(database.siteDailyStatistic.create({ data: site }))),
    ).toBe(true);
    const search = { statDate: new Date('2030-01-01'), normalizedQuery: 'car racing' };
    await database.searchQueryDailyStatistic.create({ data: search });
    expect(
      isUniqueConstraintError(
        await failureOf(database.searchQueryDailyStatistic.create({ data: search })),
      ),
    ).toBe(true);
  });

  it('refuses a country that is not a code, OTHER or UNKNOWN', async () => {
    const error = await failureOf(
      database.siteDailyStatistic.create({
        data: {
          statDate: new Date('2030-01-02'),
          device: 'MOBILE',
          country: 'Germany',
          trafficSource: 'DIRECT',
        },
      }),
    );
    expect(String(error)).toMatch(/country_check/);
  });

  it('deletes a game’s summary rows with the game', async () => {
    const game = await createGame();
    await database.gameDailyStatistic.create({
      data: {
        statDate: new Date('2030-01-03'),
        gameId: game.id,
        device: 'TABLET',
        country: 'FR',
        trafficSource: 'REFERRAL',
      },
    });
    await database.game.delete({ where: { id: game.id } });
    expect(await database.gameDailyStatistic.count({ where: { gameId: game.id } })).toBe(0);
  });
});

describe('the schema built from the migrations', () => {
  it('matches schema.prisma exactly: the analytics schema is invisible to prisma migrate diff', async () => {
    const result = await run(
      process.execPath,
      [
        PRISMA_CLI,
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      {
        cwd: PACKAGE_ROOT,
        // eslint-disable-next-line no-restricted-properties -- the Prisma CLI needs PATH and HOME from this process.
        env: { ...process.env, DATABASE_URL: isolated.url },
      },
    );
    expect(result.stdout).toMatch(/No difference detected/);
  });
});
