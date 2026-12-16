/**
 * Test helpers for player accounts: they open or close registration, as an admin saving the setting
 * does, and make email links without reading an inbox.
 */
import { createHash, randomBytes } from 'node:crypto';

import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { Redis } from 'ioredis';

import { revalidateSecret } from './backend-state';
import { requiredEnv, withClient } from './database';

/** Deletes every Redis key matching `pattern` (the API's own copies, not the website's cache). */
async function deleteRedisKeys(pattern: string): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    const keys = await redis.keys(pattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } finally {
    redis.disconnect();
  }
}

/**
 * Opens or closes player registration: stores the `registration` settings group, drops the API's cached
 * public settings and refreshes the website's `settings` tag.
 */
export async function setRegistrationOpen(
  request: APIRequestContext,
  isOpen: boolean,
): Promise<void> {
  await withClient((client) =>
    client.query(
      `insert into site_settings (id, group_key, value, updated_at)
       values (gen_random_uuid(), 'registration', $1::jsonb, now())
       on conflict (group_key) do update set value = site_settings.value || $1::jsonb, updated_at = now()`,
      [JSON.stringify({ isOpen })],
    ),
  );
  await deleteRedisKeys('zappyo:*:cache:settings:public:v*');

  const response = await request.post('/internal/revalidate', {
    data: { tags: ['settings'] },
    headers: { [REVALIDATE_SECRET_HEADER]: revalidateSecret() },
  });
  if (response.status() !== 200) {
    throw new Error(`Revalidation answered ${String(response.status())}.`);
  }
}

/**
 * Forgets the sign-up and login counts of the rate limiter: every test comes from the same address, and the
 * limits allow 5 sign-ups an hour and 10 logins in ten minutes from one address.
 */
export async function forgetAccountRateLimits(): Promise<void> {
  for (const bucket of ['register', 'player-login', 'password-reset', 'email-resend']) {
    await deleteRedisKeys(`zappyo:*:rl:${bucket}:*`);
  }
}

/** An email address no other test run uses. */
export function uniqueEmail(label: string): string {
  return `e2e-${label}-${randomBytes(6).toString('hex')}@example.test`;
}

/**
 * Makes a working email link token for the player with `email`, as the API does when it sends the email
 * (only the SHA-256 of the token is stored). Returns the token for the link.
 */
export async function issueEmailLinkToken(
  email: string,
  purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET',
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const inserted = await withClient((client) =>
    client.query(
      `insert into player_auth_tokens (id, player_user_id, purpose, token_hash, expires_at, updated_at)
       select gen_random_uuid(), id, $2::player_auth_token_purpose, $3, now() + interval '1 hour', now()
       from player_users where email = $1 and deleted_at is null`,
      [email, purpose, tokenHash],
    ),
  );
  if (inserted.rowCount !== 1) {
    throw new Error(`No player with the email ${email}.`);
  }
  return token;
}

/** Whether the player with `email` has confirmed it. */
export async function isEmailVerified(email: string): Promise<boolean> {
  const result = await withClient((client) =>
    client.query<{ verified: boolean }>(
      `select email_verified_at is not null as verified from player_users
       where email = $1 and deleted_at is null`,
      [email],
    ),
  );
  return result.rows[0]?.verified ?? false;
}

/** The password of every player the tests make. */
export const ACCOUNT_PASSWORD = 'violet lantern 42';

/** Makes a player straight through the API, as the sign-up form does; the caller deletes it afterwards. */
export async function registerPlayer(
  request: APIRequestContext,
  baseURL: string,
  name: string,
  email: string,
): Promise<void> {
  const response = await request.post('/api/v1/auth/register', {
    // The test API runs its bot check in test mode, which accepts Turnstile's dummy token (decision 0029).
    data: {
      displayName: name,
      email,
      password: ACCOUNT_PASSWORD,
      botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX',
    },
    headers: { Origin: baseURL },
  });
  if (response.status() !== 202) {
    throw new Error(`Registering answered ${String(response.status())}.`);
  }
}

/** Fills in and sends the login form the page shows. */
export async function logIn(page: Page, email: string, password = ACCOUNT_PASSWORD): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** The header's link to the account of the logged-in player. */
export function accountLink(page: Page, name: string): Locator {
  return page.getByRole('banner').getByRole('link', { name: `Your account (${name})` });
}

/** Confirms the player's email address, as the link in the confirmation email does. */
export async function confirmEmail(email: string): Promise<void> {
  await withClient((client) =>
    client.query(`update player_users set email_verified_at = now() where email = $1`, [email]),
  );
}
