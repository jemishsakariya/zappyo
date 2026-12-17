/**
 * P8-AD-02: the session rules, end to end against the real API (kyp/backend/auth-and-permissions.md
 * sections 3 and 8, kyp/adminpanel/roles-and-permissions.md section 7). The API keeps a session for two
 * hours without a request and twelve hours at most. Those times are not shortened for the tests (the API
 * has no switch for it): the test moves the session's own timestamps in PostgreSQL back and drops its
 * 60-second Redis copy, which is exactly what the time passing would do, and moves the browser's clock
 * with Playwright's fake clock for the panel's idle warning. The lockout is reached the real way, with
 * wrong passwords; the per-address rate limit is shared by every test, so its test gives the browser the
 * API's refusal instead (see that test).
 *
 * The other P8-AD-02 behaviours have their tests beside the feature: a password change signs out the
 * other sessions (`account.spec.ts`), two-factor is asked at sign-in once on (`account-two-factor.spec.ts`,
 * `guards.spec.ts`), a recovery code works once (`two-factor.spec.ts`), and turning two-factor off asks for
 * the password (`account-two-factor.spec.ts`).
 */
import { createHash, randomBytes } from 'node:crypto';

import type { BrowserContext, Page } from '@playwright/test';
import { Redis } from 'ioredis';
import pg from 'pg';

import { createTestAdmin, resetSignInLimits, type TestAdmin } from './support/admin-accounts';
import { expect, test } from './support/fixtures';
import { waitForHydration } from './support/hydration';
import { requiredEnv } from './support/test-env';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** The API's admin session times (DEFAULT_ADMIN_SESSION_POLICY in admin-sessions.service.ts). */
const IDLE_TIMEOUT_MS = 2 * HOUR_MS;
const LIFETIME_MS = 12 * HOUR_MS;
/** Wrong passwords that lock an account (DEFAULT_LOCKOUT_POLICY in lockout.ts). */
const LOCKOUT_FAILURES = 5;

const WRONG_SIGN_IN = 'Email or password is incorrect.';

/** Runs SQL on the test database. */
async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Runs commands on the test Redis. */
async function withRedis<T>(work: (redis: Redis) => Promise<T>): Promise<T> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    return await work(redis);
  } finally {
    redis.disconnect();
  }
}

/** Every Redis key matching `pattern`. */
async function keysMatching(redis: Redis, pattern: string): Promise<string[]> {
  const found: string[] = [];
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 500);
    cursor = next;
    found.push(...keys);
  } while (cursor !== '0');
  return found;
}

/** The hash the API stores for the browser's session cookie (only hashes are stored). */
async function sessionTokenHash(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find((candidate) =>
    candidate.name.endsWith('zappyo_admin'),
  );
  if (cookie === undefined) {
    throw new Error('The browser has no admin session cookie.');
  }
  return createHash('sha256').update(cookie.value).digest('hex');
}

/**
 * Moves the browser session's timestamps back by `ageMs` (its last request, or its end), as time
 * passing would, and drops the API's Redis copy so the next request reads the database.
 */
async function ageSession(
  context: BrowserContext,
  column: 'last_seen_at' | 'expires_at',
  ageMs: number,
): Promise<void> {
  const tokenHash = await sessionTokenHash(context);
  await withDatabase(async (client) => {
    const moved = await client.query(
      `update admin_sessions set ${column} = now() - make_interval(secs => $2::double precision / 1000)
       where token_hash = $1`,
      [tokenHash, ageMs],
    );
    expect(moved.rowCount).toBe(1);
  });
  await withRedis(async (redis) => {
    const copies = await keysMatching(redis, `*sess:admin:${tokenHash}`);
    if (copies.length > 0) {
      await redis.del(...copies);
    }
  });
}

/** Fills the sign-in form and sends it. */
async function submitSignIn(page: Page, email: string, password: string): Promise<void> {
  const emailField = page.getByLabel('Email');
  await waitForHydration(emailField);
  await emailField.fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('the session lasts twelve hours at most and ends after two idle hours, as the API says', async ({
  page,
  context,
  signInAs,
}) => {
  await signInAs();
  const response = await page.request.get('/api/v1/admin/auth/session');
  const session: unknown = await response.json();
  expect(session).toMatchObject({ data: { idleTimeoutSeconds: IDLE_TIMEOUT_MS / 1000 } });

  const tokenHash = await sessionTokenHash(context);
  const lifetimeMs = await withDatabase(async (client) => {
    const row = await client.query<{ lifetime_ms: string }>(
      `select extract(epoch from (expires_at - created_at)) * 1000 as lifetime_ms
       from admin_sessions where token_hash = $1`,
      [tokenHash],
    );
    return Number(row.rows[0]?.lifetime_ms);
  });
  // The session row is written a moment after its end is worked out.
  expect(Math.abs(lifetimeMs - LIFETIME_MS)).toBeLessThan(MINUTE_MS);
});

test('a session idle for just under two hours still works; over two hours it ends', async ({
  page,
  context,
  signInAs,
}) => {
  await signInAs();
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();

  await ageSession(context, 'last_seen_at', IDLE_TIMEOUT_MS - 2 * MINUTE_MS);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();

  await ageSession(context, 'last_seen_at', IDLE_TIMEOUT_MS + MINUTE_MS);
  await page.reload();
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/account')}`);
  expect((await page.request.get('/api/v1/admin/auth/session')).status()).toBe(401);
});

test('a busy session ends at its maximum lifetime', async ({ page, context, signInAs }) => {
  await signInAs();
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();

  // Used a moment ago, but its twelve hours are over.
  await ageSession(context, 'expires_at', 1000);
  await page.reload();
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/account')}`);
});

test('the panel warns before the idle limit and asks to sign in again when the session ended', async ({
  page,
  context,
  signInAs,
}) => {
  // No inbox permission, so no list refreshes itself in the background and counts as activity.
  const admin = await signInAs({ roles: ['analytics-viewer'] });
  await page.clock.install();
  await page.goto('/account');
  // Every answer of the API counts as activity, so the clock moves only once the screen has its data.
  await expect(page.getByText('You are not signed in anywhere else.')).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);

  // Two minutes before the limit the panel asks; Stay signed in keeps the session.
  await page.clock.fastForward(IDLE_TIMEOUT_MS - 2 * MINUTE_MS + 1000);
  const warning = page.getByRole('dialog', { name: 'Are you still there?' });
  await expect(warning).toContainText('You will be signed out in 2 minutes. Stay signed in?');
  await warning.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(warning).toBeHidden();

  // This time nobody answers, and on the server the two hours pass too.
  await page.clock.fastForward(IDLE_TIMEOUT_MS - 2 * MINUTE_MS + 1000);
  await expect(warning).toBeVisible();
  await ageSession(context, 'last_seen_at', IDLE_TIMEOUT_MS + MINUTE_MS);
  await page.clock.fastForward(3 * MINUTE_MS);
  const signInAgain = page.getByRole('dialog', { name: 'Sign in again' });
  await expect(signInAgain).toBeVisible();
  await expect(signInAgain.getByLabel('Email')).toHaveValue(admin.email);
});

test('a wrong current password changes nothing, and the old password still signs in', async ({
  page,
  signInAs,
}) => {
  const admin = await signInAs();
  await page.goto('/account');
  const form = page.getByRole('form', { name: 'Change password' });
  const current = form.getByLabel('Current password');
  await waitForHydration(current);
  const newPassword = `new pass ${randomBytes(6).toString('hex')}`;
  await current.fill('not the current password');
  await form.getByLabel('New password', { exact: true }).fill(newPassword);
  await form.getByLabel('Type the new password again').fill(newPassword);
  await form.getByRole('button', { name: 'Change password' }).click();
  await expect(form.getByText('Your current password is not right.')).toBeVisible();

  await page.context().clearCookies();
  await resetSignInLimits();
  await page.goto('/login');
  await submitSignIn(page, admin.email, admin.password);
  await expect(page).toHaveURL('/');
});

test('five wrong passwords lock the account: then even the right one gets the same answer', async ({
  page,
}) => {
  const admin: TestAdmin = await createTestAdmin();
  await resetSignInLimits();
  await page.goto('/login');
  for (let attempt = 0; attempt < LOCKOUT_FAILURES; attempt += 1) {
    await submitSignIn(page, admin.email, `wrong password ${String(attempt)}`);
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(WRONG_SIGN_IN);
  }
  const lockedUntil = await withDatabase(async (client) => {
    const row = await client.query<{ locked_until: Date | null }>(
      'select locked_until from admin_users where id = $1',
      [admin.id],
    );
    return row.rows[0]?.locked_until ?? null;
  });
  expect(lockedUntil?.getTime() ?? 0).toBeGreaterThan(Date.now());

  // The right password now: the screen says the same as for a wrong one, so it gives nothing away.
  await resetSignInLimits();
  await submitSignIn(page, admin.email, admin.password);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(WRONG_SIGN_IN);
  await expect(page).toHaveURL('/login');
});

test('too many sign-in tries from one address show how long to wait', async ({ page }) => {
  // Every browser test signs in from this one address, so filling the real per-address counter would
  // refuse the sign-ins of the tests running beside this one. The API's refusal is proven where it is
  // made (rate-limiter.integration.test.ts: 429, Retry-After and RATE_LIMITED once the `admin-login`
  // bucket is used up); here the browser gets that exact answer and the screen must say how long to wait.
  const admin = await createTestAdmin();
  await page.route('**/api/v1/admin/auth/login', async (route) => {
    await route.fulfill({
      status: 429,
      headers: { 'retry-after': '540', 'x-request-id': 'rate-limit-test' },
      contentType: 'application/json',
      body: JSON.stringify({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests.',
          requestId: 'rate-limit-test',
        },
      }),
    });
  });
  await page.goto('/login');
  await submitSignIn(page, admin.email, admin.password);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Too many attempts. Try again in 9 minutes.',
  );
  await expect(page).toHaveURL('/login');
});
