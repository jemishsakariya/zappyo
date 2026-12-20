/**
 * Contact messages and game reports in browser tests (P6-AD-06, P6-AD-07). They are sent the way a visitor
 * sends them: through the public routes of the test API, with the bot check's test token (the test API
 * runs `BOT_CHECK_MODE=test`, decision 0029) and an `Idempotency-Key`. Every test comes from the same
 * address, so the hourly limits of both routes, and the per-minute limit of all public routes, are cleared
 * first, and again on a `429`. The rows are deleted when the test ends,
 * as no admin route deletes them.
 */
import { randomUUID } from 'node:crypto';

import { expect } from '@playwright/test';
import { Redis } from 'ioredis';
import pg from 'pg';

import { requiredEnv } from './test-env';
import { API_TEST_URL } from './test-servers';

/** The token the bot check accepts in test mode. */
const TEST_BOT_CHECK_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/**
 * Clears, for every address, the hourly limit of a public bucket and the per-minute limit every public
 * request counts against (`*:rl:<bucket>:*`, `*:rl:global-public:*`): the parallel tests share one address,
 * so together they can fill the 300 a minute of `global-public` too.
 */
async function resetPublicLimit(bucket: 'contact' | 'game-report'): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    for (const pattern of [`*:rl:${bucket}:*`, '*:rl:global-public:*']) {
      let cursor = '0';
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
        cursor = next;
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      } while (cursor !== '0');
    }
  } finally {
    redis.disconnect();
  }
}

/** How many times a public `POST` is tried when another test filled the hourly limit meanwhile. */
const PUBLIC_POST_ATTEMPTS = 3;

/**
 * A public `POST` as the website sends it: from the website's origin, which the API's CSRF check wants.
 * Tests run in parallel from one address, so another test can fill the bucket between the reset and the
 * send; a `429` clears the bucket again and tries once more, up to {@link PUBLIC_POST_ATTEMPTS} times.
 */
async function postPublic(
  bucket: 'contact' | 'game-report',
  path: string,
  body: Record<string, unknown>,
): Promise<void> {
  let response: Response | undefined;
  for (let attempt = 1; attempt <= PUBLIC_POST_ATTEMPTS; attempt += 1) {
    await resetPublicLimit(bucket);
    response = await fetch(`${API_TEST_URL}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': randomUUID(),
        origin: requiredEnv('WEB_ORIGIN'),
      },
      body: JSON.stringify({ ...body, botCheckToken: TEST_BOT_CHECK_TOKEN }),
    });
    if (response.status !== 429) {
      break;
    }
  }
  expect(response?.status, await response?.clone().text()).toBe(201);
}

export type TestContactMessage = {
  name: string;
  email: string;
  subject: string;
  message: string;
  inquiryType?: string;
};

/** Sends a message with the website's contact form route. */
export async function sendContactMessage(message: TestContactMessage): Promise<void> {
  await postPublic('contact', '/v1/contact', { inquiryType: 'GENERAL', ...message });
}

/** Reports a public game as a player would. */
export async function sendGameReport(
  slug: string,
  report: { reason: string; message: string; reporterEmail?: string },
): Promise<void> {
  await postPublic('game-report', `/v1/games/${encodeURIComponent(slug)}/reports`, {
    ...report,
    viewport: '1280x720',
  });
}

/** Runs one statement on the test database. */
async function runSql(sql: string, values: readonly unknown[]): Promise<void> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query(sql, [...values]);
  } finally {
    await client.end();
  }
}

/** Deletes the contact messages with this subject (their events go with them). */
export async function deleteContactMessages(subject: string): Promise<void> {
  await runSql('delete from contact_submissions where subject = $1', [subject]);
}

/** Deletes the reports of this game (their events go with them). */
export async function deleteGameReports(gameId: string): Promise<void> {
  await runSql('delete from game_reports where game_id = $1', [gameId]);
}
