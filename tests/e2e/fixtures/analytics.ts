/**
 * Our own analytics in the end-to-end scenarios (P7-PL-03): the worker's analytics jobs run once, now,
 * the way an operator runs them (`pnpm --filter @zappyo/worker run-job <name>`, BE-0034), scripted visits
 * posted to the API's ingest route as the website's batches are, and the admin API's reports read back.
 *
 * The worker of the test servers runs the same jobs on their schedules (the buffer is flushed every minute,
 * the day rolled up hourly), so a scenario that runs them itself only gets there sooner. The jobs are safe
 * to run twice and beside each other (kyp/backend/analytics.md section 6); the scenarios still take turns
 * running them, through a PostgreSQL advisory lock, so two browser projects never start the same job at
 * once.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';

import { expect, test, type Page } from '@playwright/test';
import { optionalEnv, requiredEnv } from '@admin-tests/test-env';
import { AnalyticsMetricsSchema, type AnalyticsMetrics } from '@zappyo/validation';
import pg from 'pg';
import { z } from 'zod';

import { API_TEST_URL } from './admin-accounts';
import { WEB_TEST_ORIGIN } from './website';

const run = promisify(execFile);
const WORKER_FOLDER = path.join(import.meta.dirname, '../../../apps/worker');

/** The analytics jobs a scenario runs, in the order the worker's schedule runs them in a day. */
export type AnalyticsJob = 'flush-event-buffer' | 'rollup-daily-statistics' | 'compute-trending';

/**
 * Runs the worker's jobs once each, in order, from source with the repository's .env. The test API is the
 * one the jobs tell to refresh its cached lists (`compute-trending`), as the test worker's is. Against the
 * release stack (`E2E_WORKER_CONTAINER`, decision 0034) they run inside the stack's worker container, from
 * its image, with its own settings.
 */
export async function runAnalyticsJobs(jobs: readonly AnalyticsJob[]): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    // A session lock: it waits for the test that holds it, and goes when this connection closes.
    await client.query('select pg_advisory_lock(hashtext($1))', ['zappyo-e2e-turn:analytics-jobs']);
    const workerContainer = optionalEnv('E2E_WORKER_CONTAINER');
    for (const job of jobs) {
      if (workerContainer === undefined) {
        await run('pnpm', ['run', '--silent', 'run-job', job], {
          cwd: WORKER_FOLDER,
          timeout: 90_000,
          // eslint-disable-next-line no-restricted-properties -- the job reads the same .env as the test servers
          env: { ...process.env, API_INTERNAL_URL: API_TEST_URL },
        });
      } else {
        await run('docker', ['exec', workerContainer, 'node', 'dist/run-job.js', job], {
          timeout: 90_000,
        });
      }
    }
  } finally {
    await client.end();
  }
}

/** Today's UTC date (`2026-12-17`): the day the summaries count events in. */
export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The summaries count UTC days, and `rollup-daily-statistics` rebuilds today's. A scenario that plays now
 * and reads today's numbers a few minutes later would read the wrong day across midnight, so it is skipped
 * in the last minutes of a UTC day (it runs again in the next CI run).
 */
export function skipNearUtcMidnight(minutes: number): void {
  const now = new Date();
  const minutesLeft = 24 * 60 - (now.getUTCHours() * 60 + now.getUTCMinutes());
  test.skip(minutesLeft <= minutes, `Less than ${String(minutes)} minutes to UTC midnight.`);
}

// --- Scripted visits ----------------------------------------------------------------------------------

/** An ordinary desktop browser: the API counts it as a visitor (no bot rule matches). */
const DESKTOP_BROWSER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * Posts one visit per new tab to the API's ingest route, as the website's batches arrive: the player
 * appears, the game is launched, loads and is added to favorites. Each tab is a visitor of its own for the
 * day (the API hashes the tab id with the day's salt). For a game playing on another site (`buildId` null).
 */
export async function sendScriptedVisits(gameId: string, visitors: number): Promise<void> {
  for (let visitor = 0; visitor < visitors; visitor += 1) {
    const at = new Date().toISOString();
    const response = await fetch(`${API_TEST_URL}/v1/analytics/events`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: WEB_TEST_ORIGIN,
        'user-agent': DESKTOP_BROWSER,
      },
      body: JSON.stringify({
        tabId: `e2e-${randomBytes(9).toString('hex')}`,
        events: [
          { name: 'game_player_load', occurredAt: at, properties: { gameId } },
          {
            name: 'game_launch_attempt',
            occurredAt: at,
            properties: { gameId, buildId: null, adapter: 'external-iframe' },
          },
          {
            name: 'game_load_success',
            occurredAt: at,
            properties: { gameId, buildId: null, loadMs: 800, signal: 'FRAME_LOAD' },
          },
          { name: 'favorite_added', occurredAt: at, properties: { gameId } },
        ],
      }),
    });
    expect(response.status, await response.text()).toBe(202);
  }
}

// --- Reading the reports ----------------------------------------------------------------------------

const GameReportSchema = z.object({ data: z.object({ totals: AnalyticsMetricsSchema }) });

/** One game's totals for today, as `GET /v1/admin/analytics/games/{id}` gives them to the signed-in admin. */
export async function gameTotalsToday(page: Page, gameId: string): Promise<AnalyticsMetrics> {
  const today = utcToday();
  const response = await page.request.get(
    `/api/v1/admin/analytics/games/${gameId}?from=${today}&to=${today}`,
  );
  expect(response.status(), await response.text()).toBe(200);
  return GameReportSchema.parse(await response.json()).data.totals;
}

const DashboardSchema = z.object({
  data: z.object({
    activity: z
      .object({
        days: z.array(z.object({ date: z.string(), launchAttempts: z.number() })),
      })
      .nullable(),
  }),
});

/** Today's launches on the dashboard (its default range ends today), as the API gives them. */
export async function dashboardLaunchesToday(page: Page): Promise<number> {
  const response = await page.request.get('/api/v1/admin/dashboard');
  expect(response.status(), await response.text()).toBe(200);
  const { activity } = DashboardSchema.parse(await response.json()).data;
  if (activity === null) {
    throw new Error('The dashboard has no activity part for this admin.');
  }
  return activity.days.find((day) => day.date === utcToday())?.launchAttempts ?? 0;
}

const AnalyticsSettingsSchema = z.object({
  data: z.object({ values: z.object({ minimumVisitors: z.number() }) }),
});

/** How many visitors a game needs in the trending window to get a trending score at all. */
export async function minimumTrendingVisitors(page: Page): Promise<number> {
  const response = await page.request.get('/api/v1/admin/settings/analytics');
  expect(response.status(), await response.text()).toBe(200);
  return AnalyticsSettingsSchema.parse(await response.json()).data.values.minimumVisitors;
}
