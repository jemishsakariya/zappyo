/**
 * Contact messages and game reports in browser tests (P6-AD-06, P6-AD-07). They are sent the way a visitor
 * sends them: through the public routes of the test API, with the bot check's test token (the test API
 * runs `BOT_CHECK_MODE=test`, decision 0029) and an `Idempotency-Key`. Every test comes from the same
 * address, so the hourly limits of both routes are cleared first. The rows are deleted when the test ends,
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

/** Clears the hourly limit of a public bucket for every address (`*:rl:<bucket>:*`). */
async function resetPublicLimit(bucket: 'contact' | 'game-report'): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', `*:rl:${bucket}:*`, 'COUNT', 200);
      cursor = next;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  } finally {
    redis.disconnect();
  }
}

/** A public `POST` as the website sends it: from the website's origin, which the API's CSRF check wants. */
async function postPublic(path: string, body: Record<string, unknown>): Promise<void> {
  const response = await fetch(`${API_TEST_URL}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': randomUUID(),
      origin: requiredEnv('WEB_ORIGIN'),
    },
    body: JSON.stringify({ ...body, botCheckToken: TEST_BOT_CHECK_TOKEN }),
  });
  expect(response.status, await response.clone().text()).toBe(201);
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
  await resetPublicLimit('contact');
  await postPublic('/v1/contact', { inquiryType: 'GENERAL', ...message });
}

/** Reports a public game as a player would. */
export async function sendGameReport(
  slug: string,
  report: { reason: string; message: string; reporterEmail?: string },
): Promise<void> {
  await resetPublicLimit('game-report');
  await postPublic(`/v1/games/${encodeURIComponent(slug)}/reports`, {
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
