/**
 * Test helpers for the public forms that write to the staff inboxes (the contact form and game reports):
 * they forget the forms' rate-limit counts and read what the API stored.
 */
import { Redis } from 'ioredis';

import { requiredEnv, withClient } from './database';

/** The rate-limit buckets of the public forms and the developer pages (decision 0028 section 4). */
export type PublicFormBucket =
  | 'contact'
  | 'game-report'
  | 'submission-create'
  | 'submission-upload'
  | 'submission-status'
  | 'email-resend';

/**
 * Forgets the counts of these rate-limit buckets. Every test comes from the same address, and the limits
 * are small: 5 contact messages and 10 game reports an hour, 3 submissions a day, 3 resent emails an hour
 * from one address.
 */
export async function forgetRateLimits(buckets: readonly PublicFormBucket[]): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    for (const bucket of buckets) {
      const keys = await redis.keys(`zappyo:*:rl:${bucket}:*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    }
  } finally {
    redis.disconnect();
  }
}

export type StoredContactMessage = {
  name: string;
  subject: string;
  message: string;
  inquiry_type: string;
  status: string;
};

/** The contact messages stored from this email address, oldest first. */
export async function contactMessagesFrom(email: string): Promise<StoredContactMessage[]> {
  return withClient(async (client) => {
    const result = await client.query<StoredContactMessage>(
      `select name, subject, message, inquiry_type, status::text as status from contact_submissions
       where email = $1 order by created_at`,
      [email],
    );
    return result.rows;
  });
}

/** Deletes the contact messages from these addresses (their events go with them). */
export async function removeContactMessages(emails: readonly string[]): Promise<void> {
  await withClient((client) =>
    client.query(`delete from contact_submissions where email = any($1::text[])`, [emails]),
  );
}

export type StoredGameReport = {
  reason: string;
  message: string;
  reporter_email: string | null;
  build_id: string | null;
  page_url: string | null;
  viewport: string | null;
};

/** The reports stored about this game, oldest first. Deleting the game deletes them. */
export async function gameReportsOf(gameId: string): Promise<StoredGameReport[]> {
  return withClient(async (client) => {
    const result = await client.query<StoredGameReport>(
      `select reason::text as reason, message, reporter_email, build_id, page_url, viewport
       from game_reports where game_id = $1 order by created_at`,
      [gameId],
    );
    return result.rows;
  });
}
