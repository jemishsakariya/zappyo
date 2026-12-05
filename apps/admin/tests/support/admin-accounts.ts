/**
 * Test admins for the browser tests (kyp/adminpanel/testing.md section 6). Each test makes its own admin,
 * so tests never depend on each other. The admin is created the way a real one is: a row and an invite
 * written to PostgreSQL (as `pnpm db:seed` does), then the password set and two-factor enrolled through
 * the real API. The two-factor secret is kept so tests can make codes; nothing in the API is bypassed.
 */
import { createHash, randomBytes } from 'node:crypto';

import type { BrowserContext } from '@playwright/test';
import { Redis } from 'ioredis';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';

import { ADMIN_TEST_ORIGIN, API_TEST_URL } from './test-servers';

function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for the browser tests (see .env.example).`);
  }
  return value;
}

export type TestAdmin = {
  id: string;
  email: string;
  password: string;
  displayName: string;
  /** Base32 secret of the authenticator app; `null` while two-factor is not set up. */
  totpSecret: string | null;
  recoveryCodes: string[];
};

export type TestAdminOptions = {
  /** Role keys, for example `super-admin`. */
  roles?: readonly string[];
  /** Set up two-factor too (the default). `false` leaves the admin to the enrolment wizard. */
  enrolTwoFactor?: boolean;
};

/** The six-digit code the authenticator app shows now for this secret. */
export function totpCode(secret: string): string {
  return new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
}

/**
 * The code for the next 30-second step. The API accepts one step either side of now, and the next step
 * has never been used, so this works even right after enrolment used the current one.
 */
export function upcomingTotpCode(secret: string): string {
  return new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate({
    timestamp: Date.now() + 30_000,
  });
}

/**
 * A code that has not been used yet. The API refuses a code from a 30-second step it has already accepted
 * (replay protection), so a second sign-in in the same step waits for the next one.
 */
export async function freshTotpCode(secret: string, lastUsed: string | null): Promise<string> {
  let code = totpCode(secret);
  while (code === lastUsed) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    code = totpCode(secret);
  }
  return code;
}

/**
 * Lets the next sign-ins through. The sign-in routes allow ten tries per address in ten minutes, and
 * reset links are limited per address and per email; every test comes from the same address, so the
 * counters are cleared before each one.
 */
export async function resetSignInLimits(): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', '*:rl:*', 'COUNT', 200);
      cursor = next;
      const signInKeys = keys.filter((key) => /:rl:(admin-login|password-reset):/.test(key));
      if (signInKeys.length > 0) {
        await redis.del(...signInKeys);
      }
    } while (cursor !== '0');
  } finally {
    redis.disconnect();
  }
}

/** A call to the test API as the admin panel would make it: same Origin, the session cookie, CSRF. */
class ApiSession {
  private cookie = '';
  private csrfToken = '';

  async call(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(`${API_TEST_URL}/v1/admin${path}`, {
      method,
      headers: {
        origin: ADMIN_TEST_ORIGIN,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie === '' ? {} : { cookie: this.cookie }),
        ...(this.csrfToken === '' ? {} : { 'x-csrf-token': this.csrfToken }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const setCookie = response.headers
      .getSetCookie()
      .find((value) => value.includes('zappyo_admin='));
    if (setCookie !== undefined) {
      this.cookie = setCookie.split(';')[0] ?? '';
    }
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${method} ${path} answered ${String(response.status)}: ${text}`);
    }
    const parsed: unknown = text === '' ? null : JSON.parse(text);
    return parsed;
  }

  /** `zappyo_admin=<token>`, the cookie of the latest session. */
  sessionCookie(): string {
    return this.cookie;
  }

  async refreshCsrf(): Promise<void> {
    const session = await this.call('GET', '/auth/session');
    this.csrfToken = readString(session, ['data', 'csrfToken']);
  }
}

function readString(value: unknown, path: readonly string[]): string {
  let current: unknown = value;
  for (const key of path) {
    current =
      typeof current === 'object' && current !== null ? Reflect.get(current, key) : undefined;
  }
  if (typeof current !== 'string') {
    throw new Error(`Expected text at ${path.join('.')}`);
  }
  return current;
}

/** Creates a new admin with a password, the given roles and (by default) two-factor set up. */
export async function createTestAdmin(options: TestAdminOptions = {}): Promise<TestAdmin> {
  const roles = options.roles ?? ['super-admin'];
  const label = randomBytes(4).toString('hex');
  const email = `e2e-${label}@zappyo.test`;
  const displayName = `Test ${label.slice(0, 4)}`;
  const password = `Pass-${randomBytes(9).toString('base64url')}-phrase`;
  const inviteToken = randomBytes(32).toString('base64url');

  let id: string | undefined;
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query('begin');
    // Ids are UUID v7, like the ones the API creates.
    const created = await client.query<{ id: string }>(
      `insert into admin_users (id, email, display_name, created_at, updated_at)
       values (uuidv7(), $1, $2, now(), now()) returning id`,
      [email, displayName],
    );
    id = created.rows[0]?.id;
    if (id === undefined) {
      throw new Error('The admin row was not created.');
    }
    const assigned = await client.query(
      `insert into admin_user_roles (admin_user_id, role_id, created_at, updated_at)
       select $1, id, now(), now() from roles where key = any($2::text[])`,
      [id, roles],
    );
    if (assigned.rowCount !== roles.length) {
      throw new Error(`Unknown role in ${roles.join(', ')}. Run pnpm db:seed.`);
    }
    await client.query(
      `insert into admin_auth_tokens (id, admin_user_id, purpose, token_hash, expires_at, created_at, updated_at)
       values (uuidv7(), $1, 'INVITE', $2, now() + interval '1 hour', now(), now())`,
      [id, createHash('sha256').update(inviteToken).digest('hex')],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }

  await resetSignInLimits();
  const api = new ApiSession();
  await api.call('POST', '/auth/password/reset', { token: inviteToken, password });

  const admin: TestAdmin = {
    id,
    email,
    password,
    displayName,
    totpSecret: null,
    recoveryCodes: [],
  };
  if (options.enrolTwoFactor === false) {
    return admin;
  }
  await api.call('POST', '/auth/login', { email, password });
  await api.refreshCsrf();
  const enrolment = await api.call('POST', '/auth/totp/enrol');
  const secret = readString(enrolment, ['data', 'secret']);
  const confirmed = await api.call('POST', '/auth/totp/confirm', { code: totpCode(secret) });
  const codes: unknown =
    typeof confirmed === 'object' && confirmed !== null
      ? Reflect.get(Reflect.get(confirmed, 'data') ?? {}, 'recoveryCodes')
      : [];
  await resetSignInLimits();
  return {
    ...admin,
    totpSecret: secret,
    recoveryCodes: Array.isArray(codes) ? codes.map(String) : [],
  };
}

/**
 * Signs the admin in through the real API (password, then the next step's two-factor code) and puts the
 * session cookie in the browser, so a test can start on a panel page. Uses the code of the next 30-second
 * step, so call it once per admin per minute.
 */
export async function signInThroughApi(context: BrowserContext, admin: TestAdmin): Promise<void> {
  if (admin.totpSecret === null) {
    throw new Error('The test admin has no two-factor yet.');
  }
  await resetSignInLimits();
  const api = new ApiSession();
  await api.call('POST', '/auth/login', { email: admin.email, password: admin.password });
  await api.refreshCsrf();
  await api.call('POST', '/auth/totp/verify', { code: upcomingTotpCode(admin.totpSecret) });
  const [name = '', value = ''] = api.sessionCookie().split('=');
  await context.addCookies([
    { name, value, url: ADMIN_TEST_ORIGIN, httpOnly: true, sameSite: 'Lax' },
  ]);
}

/**
 * The link in the newest email of this template to this address, read from the queued `send-email` job
 * (development and tests have no mail server; the worker would only log it). `variable` names the link
 * in the template's variables, for example `resetUrl`.
 */
export async function latestEmailLink(
  template: string,
  to: string,
  variable: string,
): Promise<string> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    let newest: { at: number; link: string } | null = null;
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(
        cursor,
        'MATCH',
        `zappyo:*:bull:email:send-email.${template}.*`,
        'COUNT',
        200,
      );
      cursor = next;
      for (const key of keys) {
        const [data, timestamp] = await redis.hmget(key, 'data', 'timestamp');
        if (typeof data !== 'string') {
          continue;
        }
        const envelope: unknown = JSON.parse(data);
        const payload = readObject(envelope, 'payload');
        const link = readObject(payload, 'variables')[variable];
        const at = Number(timestamp ?? 0);
        if (payload.to === to && typeof link === 'string' && (newest === null || at > newest.at)) {
          newest = { at, link };
        }
      }
    } while (cursor !== '0');
    if (newest === null) {
      throw new Error(`No ${template} email to ${to} is queued.`);
    }
    return newest.link;
  } finally {
    redis.disconnect();
  }
}

function readObject(value: unknown, key: string): Record<string, unknown> {
  const inner: unknown =
    typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
  if (typeof inner !== 'object' || inner === null) {
    throw new Error(`Expected an object at ${key}`);
  }
  return Object.fromEntries(Object.entries(inner));
}
