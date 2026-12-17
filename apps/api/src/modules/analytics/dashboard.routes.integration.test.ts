/**
 * P2-BE-25 and P7-BE-08: the dashboard against a real database and real BullMQ queues. Each test file has
 * its own database, so the counts are exact: the file seeds every case once and checks the totals. Each
 * Phase 7 part is checked against its detail screen's route for the same range, and against its
 * permission; a part whose source is down is `null` and named in `unavailable` while the rest answers.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import {
  AdminDashboardSchema,
  AdReportSchema,
  AnalyticsOverviewSchema,
  AuditLogListItemSchema,
  dataOf,
  ErrorBodySchema,
  GAME_STATUSES,
  InboxCountsSchema,
  listOf,
  QUEUE_NAMES,
  SystemQueuesSchema,
  type AdminDashboard,
  type BuildStatus,
  type GameStatus,
  type PermissionKey,
} from '@zappyo/validation';
import { Queue } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { ServiceUnavailableError } from '#src/common/errors/index.js';
import { createQueueInspector, type QueueInspector } from '#src/common/queues/queue-inspector.js';
import { createManualClock } from '#src/common/time/clock.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();
const DashboardBody = dataOf(AdminDashboardSchema);

/** "Today" for the default range: the last 7 days are 2026-12-11 to 2026-12-17. */
const clock = createManualClock(new Date('2026-12-17T12:00:00.000Z'));
/** This file's own BullMQ prefix, so no other test or a running worker sees its queues. */
const PREFIX = `zappyo-test-dashboard-${randomUUID().slice(0, 8)}`;

/** Every permission the Phase 7 parts need, and the dashboard's own. */
const EVERY_PART: readonly PermissionKey[] = [
  'dashboard.view',
  'games.view',
  'analytics.view',
  'submissions.view',
  'settings.manage',
  'audit-logs.view',
  'ads.view',
];

let testApp: TestApp;
let inspector: QueueInspector;
let viewer: SignedInAdmin;
let everything: SignedInAdmin;

beforeAll(async () => {
  inspector = createQueueInspector({
    redisUrl: inject('redisUrl'),
    prefix: PREFIX,
    logger: pino({ level: 'silent' }),
  });
  testApp = await buildTestApp({ database: database.client, queues: inspector, clock });
  viewer = await loginAsAdmin(database.client, {
    permissions: ['dashboard.view', 'games.view'],
    now: clock.now(),
  });
  everything = await loginAsAdmin(database.client, { permissions: EVERY_PART, now: clock.now() });
});

afterAll(async () => {
  await testApp.close();
  await inspector.close();
});

/** Every queue with nothing in it. */
const EMPTY_QUEUES = QUEUE_NAMES.map((queue) => ({
  queue,
  waiting: 0,
  active: 0,
  delayed: 0,
  failed: 0,
  completed: 0,
  isPaused: false,
}));

function unique(): string {
  return randomBytes(5).toString('hex');
}

async function createGame(status: GameStatus, options: { deleted?: boolean } = {}) {
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: `Game ${unique()}`,
      integrationMethod: 'ZIP_UPLOAD',
      ...(options.deleted === true ? { deletedAt: new Date() } : {}),
    },
  });
  if (status === 'PUBLISHED') {
    // A published game needs a live build (database check).
    const build = await createBuild(game.id, 'READY');
    await database.client.game.update({
      where: { id: game.id },
      data: { status, activeBuildId: build.id, publishedAt: new Date() },
    });
  } else if (status === 'SCHEDULED') {
    await database.client.game.update({
      where: { id: game.id },
      data: { status, scheduledPublishAt: new Date(Date.now() + 86_400_000) },
    });
  } else if (status !== 'DRAFT') {
    await database.client.game.update({ where: { id: game.id }, data: { status } });
  }
  return game;
}

let nextVersion = 1;
async function createBuild(
  gameId: string,
  status: BuildStatus,
  options: { filesDeleted?: boolean; createdAt?: Date } = {},
) {
  nextVersion += 1;
  return database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber: nextVersion,
      status,
      storagePrefix: `games/${unique()}/`,
      entryPoint: 'index.html',
      ...(options.filesDeleted === true ? { filesDeletedAt: new Date() } : {}),
      ...(options.createdAt === undefined ? {} : { createdAt: options.createdAt }),
    },
  });
}

async function dashboard(
  actor: SignedInAdmin = viewer,
  query = '',
  app: TestApp = testApp,
): Promise<AdminDashboard> {
  const response = await app.app.inject({
    method: 'GET',
    url: `/v1/admin/dashboard${query}`,
    cookies: actor.cookies,
  });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return DashboardBody.parse(response.json()).data;
}

/** A detail screen's route, read as the same admin. */
async function read(url: string, actor: SignedInAdmin = everything): Promise<unknown> {
  const response = await testApp.app.inject({ method: 'GET', url, cookies: actor.cookies });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

function day(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

describe('GET /v1/admin/dashboard', () => {
  it('answers zeros for every status before there is anything', async () => {
    const numbers = await dashboard();
    expect(numbers).toEqual({
      gamesByStatus: Object.fromEntries(GAME_STATUSES.map((status) => [status, 0])),
      buildsInProgress: 0,
      buildsFailed: 0,
      recentBuilds: [],
      // Of the Phase 7 parts this admin may see only the queues (`games.view`): all empty.
      activity: null,
      pendingSubmissions: null,
      queues: EMPTY_QUEUES,
      storage: null,
      recentActivity: null,
      ads: null,
      unavailable: [],
    });
  });

  it('counts games per status and builds in progress and failed, leaving out the bin and deleted builds', async () => {
    const drafts = [await createGame('DRAFT'), await createGame('DRAFT')];
    await createGame('IN_REVIEW');
    // Its live build is READY: in neither build number.
    await createGame('PUBLISHED');
    await createGame('SCHEDULED');
    await createGame('HIDDEN');
    await createGame('ARCHIVED');
    const binned = await createGame('DRAFT', { deleted: true });
    const [first, second] = drafts;
    if (first === undefined || second === undefined) {
      throw new Error('Two drafts were made.');
    }
    for (const status of ['UPLOADING', 'QUEUED', 'SCANNING', 'PROCESSING'] as const) {
      await createBuild(first.id, status);
    }
    await createBuild(first.id, 'FAILED');
    await createBuild(second.id, 'REJECTED');
    await createBuild(second.id, 'READY');
    // Left out: a deleted failed build, and builds of a game in the bin.
    await createBuild(second.id, 'FAILED', { filesDeleted: true });
    await createBuild(binned.id, 'QUEUED');
    await createBuild(binned.id, 'FAILED');

    const numbers = await dashboard();

    expect(numbers.gamesByStatus).toEqual({
      DRAFT: 2,
      IN_REVIEW: 1,
      SCHEDULED: 1,
      PUBLISHED: 1,
      HIDDEN: 1,
      ARCHIVED: 1,
    });
    expect(numbers.buildsInProgress).toBe(4);
    expect(numbers.buildsFailed).toBe(2);
  });

  it('lists the five newest builds, newest first, with their game', async () => {
    const game = await createGame('DRAFT');
    const base = Date.now() + 60_000;
    const made = [];
    for (let index = 0; index < 6; index += 1) {
      made.push(await createBuild(game.id, 'READY', { createdAt: new Date(base + index * 1000) }));
    }
    // Newer than all of them but left out: deleted files, a game in the bin.
    await createBuild(game.id, 'READY', { filesDeleted: true, createdAt: new Date(base + 10_000) });
    const binned = await createGame('DRAFT', { deleted: true });
    await createBuild(binned.id, 'READY', { createdAt: new Date(base + 20_000) });

    const { recentBuilds } = await dashboard();

    expect(recentBuilds?.map((build) => build.id)).toEqual(
      made
        .slice(1)
        .reverse()
        .map((build) => build.id),
    );
    expect(recentBuilds?.[0]).toEqual({
      id: made[5]?.id,
      gameId: game.id,
      gameTitle: game.title,
      versionNumber: made[5]?.versionNumber,
      status: 'READY',
      createdAt: made[5]?.createdAt.toISOString(),
    });
  });

  it('gives the counts but not the builds to an admin who may not see games', async () => {
    const countsOnly = await loginAsAdmin(database.client, {
      permissions: ['dashboard.view'],
      now: clock.now(),
    });
    const numbers = await dashboard(countsOnly);
    expect(numbers.recentBuilds).toBeNull();
    expect(numbers.gamesByStatus.DRAFT).toBeGreaterThan(0);
    // No Phase 7 part either: each needs the permission of its detail screen.
    expect(numbers).toMatchObject({
      activity: null,
      pendingSubmissions: null,
      queues: null,
      storage: null,
      recentActivity: null,
      ads: null,
      unavailable: [],
    });
  });

  it('needs dashboard.view and a session', async () => {
    const permissions: PermissionKey[] = ['games.view'];
    const other = await loginAsAdmin(database.client, { permissions, now: clock.now() });
    const refused = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/dashboard',
      cookies: other.cookies,
    });
    expect(refused.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(refused.json()).error.code).toBe('FORBIDDEN');
    const anonymous = await testApp.app.inject({ method: 'GET', url: '/v1/admin/dashboard' });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('GET /v1/admin/dashboard: the Phase 7 parts', () => {
  /** Zero counts for the columns not given (the summary tables' other columns default to 0). */
  const noLoads = {
    pageViews: 0,
    uniqueVisitors: 0,
    playerLoads: 0,
    launchAttempts: 0,
    successfulLoads: 0,
    failedLoads: 0,
  };

  async function summaryGame(title: string) {
    return database.client.game.create({
      data: {
        gameKey: `g${unique()}`,
        slug: `${title.toLowerCase().replaceAll(' ', '-')}-${unique()}`,
        title,
        integrationMethod: 'ZIP_UPLOAD',
      },
      select: { id: true, title: true, slug: true },
    });
  }

  it('shows launches, visitors and popular games for the last 7 days, as the analytics overview does', async () => {
    const puzzle = await summaryGame('Block Puzzle');
    const racer = await summaryGame('Car Racing');
    const onlyViewed = await summaryGame('Only Viewed');
    const where = { device: 'DESKTOP' as const, country: 'DE', trafficSource: 'DIRECT' as const };
    await database.client.gameDailyStatistic.createMany({
      data: [
        {
          ...noLoads,
          ...where,
          statDate: day('2026-12-11'),
          gameId: puzzle.id,
          uniqueVisitors: 6,
          launchAttempts: 8,
          successfulLoads: 6,
        },
        {
          ...noLoads,
          ...where,
          statDate: day('2026-12-17'),
          gameId: puzzle.id,
          uniqueVisitors: 3,
          launchAttempts: 2,
          successfulLoads: 2,
        },
        {
          ...noLoads,
          ...where,
          statDate: day('2026-12-17'),
          gameId: racer.id,
          uniqueVisitors: 15,
          launchAttempts: 20,
          successfulLoads: 10,
          failedLoads: 10,
        },
        // Page views but no launch: not a popular game.
        {
          ...noLoads,
          ...where,
          statDate: day('2026-12-12'),
          gameId: onlyViewed.id,
          pageViews: 5,
          uniqueVisitors: 4,
        },
        // The day before the range.
        {
          ...noLoads,
          ...where,
          statDate: day('2026-12-10'),
          gameId: racer.id,
          uniqueVisitors: 50,
          launchAttempts: 99,
          successfulLoads: 99,
        },
      ],
    });
    await database.client.siteDailyStatistic.createMany({
      data: [
        { ...where, statDate: day('2026-12-11'), pageViews: 100, uniqueVisitors: 40 },
        { ...where, statDate: day('2026-12-17'), pageViews: 60, uniqueVisitors: 30 },
        { ...where, statDate: day('2026-12-10'), pageViews: 900, uniqueVisitors: 999 },
      ],
    });

    const { activity } = await dashboard(everything);

    expect(activity).toMatchObject({
      range: { from: '2026-12-11', to: '2026-12-17' },
      launchAttempts: 30,
      successfulLoads: 18,
      estimatedVisitors: 70,
    });
    expect(activity?.days).toEqual([
      { date: '2026-12-11', launchAttempts: 8, estimatedVisitors: 40 },
      { date: '2026-12-12', launchAttempts: 0, estimatedVisitors: 0 },
      { date: '2026-12-13', launchAttempts: 0, estimatedVisitors: 0 },
      { date: '2026-12-14', launchAttempts: 0, estimatedVisitors: 0 },
      { date: '2026-12-15', launchAttempts: 0, estimatedVisitors: 0 },
      { date: '2026-12-16', launchAttempts: 0, estimatedVisitors: 0 },
      { date: '2026-12-17', launchAttempts: 22, estimatedVisitors: 30 },
    ]);
    expect(activity?.popularGames).toEqual([
      { game: racer, launchAttempts: 20, estimatedVisitors: 15 },
      { game: puzzle, launchAttempts: 10, estimatedVisitors: 9 },
    ]);

    // The same numbers as the analytics overview for the same range.
    const overview = dataOf(AnalyticsOverviewSchema).parse(
      await read('/v1/admin/analytics/overview?from=2026-12-11&to=2026-12-17'),
    ).data;
    expect(activity?.launchAttempts).toBe(overview.totals.launchAttempts);
    expect(activity?.successfulLoads).toBe(overview.totals.successfulLoads);
    expect(activity?.estimatedVisitors).toBe(overview.totals.estimatedVisitors);

    // A chosen range.
    const chosen = await dashboard(everything, '?from=2026-12-10&to=2026-12-10');
    expect(chosen.activity).toMatchObject({
      range: { from: '2026-12-10', to: '2026-12-10' },
      launchAttempts: 99,
      estimatedVisitors: 999,
      days: [{ date: '2026-12-10', launchAttempts: 99, estimatedVisitors: 999 }],
      popularGames: [{ game: racer, launchAttempts: 99, estimatedVisitors: 50 }],
    });
  });

  it('refuses one date without the other, and a range over 366 days', async () => {
    for (const query of ['?from=2026-12-01', '?to=2026-12-01', '?from=2025-01-01&to=2026-12-17']) {
      const response = await testApp.app.inject({
        method: 'GET',
        url: `/v1/admin/dashboard${query}`,
        cookies: everything.cookies,
      });
      expect(response.statusCode, query).toBe(400);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('counts the submissions waiting for a review, as the inbox counts do', async () => {
    const developer = await database.client.developer.create({
      data: { name: 'Dashboard Studio', email: `studio-${unique()}@example.test` },
    });
    for (const status of ['PENDING_REVIEW', 'PENDING_REVIEW', 'APPROVED'] as const) {
      await database.client.gameSubmission.create({
        data: {
          developerId: developer.id,
          gameTitle: 'Counted',
          description: 'A game.',
          gameType: 'HTML5',
          hasDistributionRights: true,
          acceptedTermsAt: new Date(),
          acceptedTermsVersion: '2026-12-01',
          idempotencyKey: randomUUID(),
          status,
        },
      });
    }
    const { pendingSubmissions } = await dashboard(everything);
    expect(pendingSubmissions).toBe(2);
    const counts = dataOf(InboxCountsSchema).parse(await read('/v1/admin/inbox-counts')).data;
    expect(pendingSubmissions).toBe(counts.submissionsPendingReview);
  });

  it('counts the jobs added to the queues, as the jobs screen does', async () => {
    const email = new Queue('email', { connection: { url: inject('redisUrl') }, prefix: PREFIX });
    try {
      await email.add('send-email', { kind: 'test' });
      await email.add('send-email', { kind: 'test' });
      await email.add('send-email', { kind: 'test' }, { delay: 3_600_000 });
      const { queues } = await dashboard(everything);
      expect(queues?.find((queue) => queue.queue === 'email')).toMatchObject({
        waiting: 2,
        delayed: 1,
      });
      const system = dataOf(SystemQueuesSchema).parse(await read('/v1/admin/system/queues')).data;
      expect(queues).toEqual(system.queues);
    } finally {
      await email.obliterate({ force: true });
      await email.close();
    }
  });

  it('says storage was never measured, then gives the newest snapshot', async () => {
    expect((await dashboard(everything)).storage).toEqual({ status: 'NEVER_MEASURED' });
    const buckets = [
      { bucket: 'quarantine', bytes: 5, objectCount: 1 },
      { bucket: 'games', bytes: 200, objectCount: 3 },
      { bucket: 'media', bytes: 45, objectCount: 2 },
    ];
    for (const [date, totalBytes] of [
      ['2026-12-15', 100n],
      ['2026-12-16', 250n],
    ] as const) {
      await database.client.storageUsageSnapshot.create({
        data: {
          date: day(date),
          measuredAt: new Date(`${date}T04:15:00.000Z`),
          totalBytes,
          buckets,
          biggestGames: [],
          inactiveBuilds: { builds: [], count: 0, bytes: 0 },
          temporaryBytes: 0n,
          temporaryFileCount: 0,
        },
      });
    }
    expect((await dashboard(everything)).storage).toEqual({
      status: 'MEASURED',
      measuredAt: '2026-12-16T04:15:00.000Z',
      date: '2026-12-16',
      totalBytes: 250,
      buckets,
    });
  });

  it('lists the ten newest audit entries, as the first page of the audit log', async () => {
    const base = Date.now();
    await database.client.auditLog.createMany({
      data: Array.from({ length: 12 }, (_, index) => ({
        adminUserId: everything.adminUserId,
        action: 'settings.updated',
        entityType: 'settings',
        entityId: 'games',
        summary: `Saved the games settings ${index}`,
        createdAt: new Date(base + index * 1000),
      })),
    });
    const { recentActivity } = await dashboard(everything);
    expect(recentActivity).toHaveLength(10);
    expect(recentActivity?.[0]?.summary).toBe('Saved the games settings 11');
    const firstPage = listOf(AuditLogListItemSchema).parse(
      await read('/v1/admin/audit-logs?pageSize=10'),
    ).data;
    expect(recentActivity).toEqual(firstPage);
  });

  it('shows the ads as waiting for provider approval, with zero totals, until a provider reports', async () => {
    const waiting = await dashboard(everything);
    expect(waiting.ads).toEqual({
      status: 'WAITING_FOR_PROVIDER_APPROVAL',
      providers: [],
      currency: null,
      totals: {
        adRequests: 0,
        impressions: 0,
        clicks: 0,
        estimatedEarningsMicros: 0,
        fillRate: null,
        clickThroughRate: null,
        cpmMicros: null,
        rpmMicros: null,
      },
    });

    const snapshot = (date: string, counts: [number, number, number, number]) => ({
      providerKey: 'adsense_display' as const,
      reportDate: day(date),
      placementKey: 'game_below_player',
      dimensionKey: `game_below_player||DESKTOP|US-${date}`,
      device: 'DESKTOP',
      country: 'US',
      adRequests: BigInt(counts[0]),
      impressions: BigInt(counts[1]),
      clicks: BigInt(counts[2]),
      estimatedEarningsMicros: BigInt(counts[3]),
    });
    await database.client.adReportingSnapshot.createMany({
      data: [
        snapshot('2026-12-12', [100, 80, 4, 400_000]),
        // Before the range.
        snapshot('2026-12-01', [999, 999, 999, 999]),
      ],
    });
    const reported = await dashboard(everything);
    expect(reported.ads).toMatchObject({
      status: 'READY',
      providers: ['adsense_display'],
      currency: 'USD',
      totals: { adRequests: 100, impressions: 80, clicks: 4, estimatedEarningsMicros: 400_000 },
    });
    const report = dataOf(AdReportSchema).parse(
      await read('/v1/admin/ads/reports?from=2026-12-11&to=2026-12-17'),
    ).data;
    expect(reported.ads?.totals).toEqual(report.totals);
  });

  it('gives each part only with the permission of its detail screen', async () => {
    const analyticsOnly = await loginAsAdmin(database.client, {
      permissions: ['dashboard.view', 'analytics.view'],
      now: clock.now(),
    });
    expect(await dashboard(analyticsOnly)).toMatchObject({
      activity: { range: { from: '2026-12-11', to: '2026-12-17' } },
      recentBuilds: null,
      pendingSubmissions: null,
      queues: null,
      storage: null,
      recentActivity: null,
      ads: null,
      unavailable: [],
    });

    const noAuditLog = await loginAsAdmin(database.client, {
      permissions: EVERY_PART.filter((permission) => permission !== 'audit-logs.view'),
      now: clock.now(),
    });
    const withoutAudit = await dashboard(noAuditLog);
    expect(withoutAudit.recentActivity).toBeNull();
    expect(withoutAudit.activity).not.toBeNull();
    expect(withoutAudit.pendingSubmissions).not.toBeNull();
    expect(withoutAudit.queues).not.toBeNull();
    expect(withoutAudit.storage).not.toBeNull();
    expect(withoutAudit.ads).not.toBeNull();

    const noAnalytics = await loginAsAdmin(database.client, {
      permissions: EVERY_PART.filter((permission) => permission !== 'analytics.view'),
      now: clock.now(),
    });
    const withoutAnalytics = await dashboard(noAnalytics);
    expect(withoutAnalytics.activity).toBeNull();
    expect(withoutAnalytics.recentActivity).not.toBeNull();
  });

  it('still answers when the job queues cannot be read, naming the part that is missing', async () => {
    const down = () =>
      Promise.reject(
        new ServiceUnavailableError('SERVICE_UNAVAILABLE', 'The job queues cannot be read.'),
      );
    const downQueues: QueueInspector = {
      counts: down,
      listJobs: down,
      close: () => Promise.resolve(),
    };
    const outage = await buildTestApp({ database: database.client, queues: downQueues, clock });
    try {
      const numbers = await dashboard(everything, '', outage);
      expect(numbers.queues).toBeNull();
      expect(numbers.unavailable).toEqual(['queues']);
      expect(numbers.activity).not.toBeNull();
      expect(numbers.storage).not.toBeNull();
      expect(numbers.gamesByStatus.DRAFT).toBeGreaterThan(0);
      expect(
        outage.logLines.some(
          (line) => line.msg === 'a dashboard part could not be read' && line.part === 'queues',
        ),
      ).toBe(true);
      // An admin who may not see the queues is not told they are down.
      const analyticsOnly = await loginAsAdmin(database.client, {
        permissions: ['dashboard.view', 'analytics.view'],
        now: clock.now(),
      });
      expect((await dashboard(analyticsOnly, '', outage)).unavailable).toEqual([]);
    } finally {
      await outage.close();
    }
  });
});
