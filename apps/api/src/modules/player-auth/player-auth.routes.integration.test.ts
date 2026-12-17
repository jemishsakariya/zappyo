import {
  dataOf,
  ErrorBodySchema,
  PlayerAuthMessageSchema,
  PlayerCurrentSessionSchema,
  PlayerSchema,
  SUPER_ADMIN_ROLE_KEY,
  type SendEmailPayload,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BOT_CHECK_TEST_TOKEN } from '#src/common/bot-check/index.js';
import { DEFAULT_RATE_LIMITS, type RateLimitRules } from '#src/common/rate-limit/buckets.js';
import { createManualClock } from '#src/common/time/clock.js';
import { ADMIN_COOKIE } from '#test/helpers/admin-requests.js';
import { buildTestApp, TEST_WEB_ORIGIN, type TestApp } from '#test/helpers/build-test-app.js';
import { createPlayerUser, TEST_PLAYER_PASSWORD } from '#test/helpers/factories/index.js';
import { loginAsAdmin } from '#test/helpers/login-as-admin.js';
import {
  PLAYER_COOKIE,
  playerWriteHeaders,
  WEB_ORIGIN_HEADER,
} from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const DAY_MS = 24 * 60 * 60 * 1000;
const NEW_PASSWORD = 'my new player password';

/** The per-IP and per-email limits have their own tests; elsewhere they must not get in the way. */
const ROOMY_LIMITS: RateLimitRules = {
  ...DEFAULT_RATE_LIMITS,
  'player-login': { limit: 1_000, windowSeconds: 600, failClosed: true },
  register: { limit: 1_000, windowSeconds: 3_600, failClosed: true },
  'password-reset': { limit: 1_000, windowSeconds: 3_600, failClosed: true },
  'email-resend': { limit: 1_000, windowSeconds: 3_600, failClosed: true },
};

const MessageBody = dataOf(PlayerAuthMessageSchema);
const SessionBody = dataOf(PlayerCurrentSessionSchema);
const LoginBody = dataOf(z.object({ player: PlayerSchema, csrfToken: z.string() }));

function appWith(options: Parameters<typeof buildTestApp>[0] = {}): Promise<TestApp> {
  return buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS, ...options });
}

async function setRegistration(isOpen: boolean): Promise<void> {
  await database.client.siteSetting.upsert({
    where: { groupKey: 'registration' },
    create: { groupKey: 'registration', value: { isOpen } },
    update: { value: { isOpen } },
  });
}

function uniqueEmail(name: string): string {
  return `${name}-${Math.random().toString(36).slice(2, 10)}@example.com`;
}

function errorOf(response: { json(): unknown }) {
  const { code, message } = ErrorBodySchema.parse(response.json()).error;
  return { code, message };
}

function register(
  testApp: TestApp,
  body: { email: string; password?: string; displayName?: string; botCheckToken?: string },
  remoteAddress = '203.0.113.20',
) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    headers: WEB_ORIGIN_HEADER,
    remoteAddress,
    payload: {
      password: TEST_PLAYER_PASSWORD,
      displayName: 'New Player',
      botCheckToken: BOT_CHECK_TEST_TOKEN,
      ...body,
    },
  });
}

function login(testApp: TestApp, email: string, password: string, cookieToken?: string) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    headers: WEB_ORIGIN_HEADER,
    remoteAddress: '203.0.113.30',
    payload: { email, password },
    ...(cookieToken === undefined ? {} : { cookies: { [PLAYER_COOKIE]: cookieToken } }),
  });
}

async function loginToken(testApp: TestApp, email: string, password = TEST_PLAYER_PASSWORD) {
  const response = await login(testApp, email, password);
  expect(response.statusCode).toBe(200);
  return cookieToken(response);
}

function cookieToken(response: { cookies: Array<{ name: string; value: string }> }): string {
  return response.cookies.find((cookie) => cookie.name === PLAYER_COOKIE)?.value ?? '';
}

async function sessionOf(testApp: TestApp, token: string) {
  const response = await testApp.app.inject({
    url: '/v1/auth/session',
    cookies: { [PLAYER_COOKIE]: token },
  });
  expect(response.statusCode).toBe(200);
  return SessionBody.parse(response.json()).data;
}

function post(testApp: TestApp, url: string, token: string, payload?: object) {
  return testApp.app.inject({
    method: 'POST',
    url,
    headers: playerWriteHeaders(token),
    cookies: { [PLAYER_COOKIE]: token },
    ...(payload === undefined ? {} : { payload }),
  });
}

function tokenOfLink(email: SendEmailPayload | undefined): string {
  if (email === undefined) {
    throw new Error('No email was queued.');
  }
  if (email.template === 'player-verify-email') {
    return new URL(email.variables.verifyUrl).searchParams.get('token') ?? '';
  }
  if (email.template === 'player-password-reset') {
    return new URL(email.variables.resetUrl).searchParams.get('token') ?? '';
  }
  throw new Error(`Unexpected email: ${email.template}`);
}

function verify(testApp: TestApp, token: string) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/verify-email',
    headers: WEB_ORIGIN_HEADER,
    payload: { token },
  });
}

function forgot(testApp: TestApp, email: string, remoteAddress = '203.0.113.40') {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/password/forgot',
    headers: WEB_ORIGIN_HEADER,
    remoteAddress,
    payload: { email },
  });
}

function reset(testApp: TestApp, token: string, password = NEW_PASSWORD) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/password/reset',
    headers: WEB_ORIGIN_HEADER,
    payload: { token, password },
  });
}

describe('POST /v1/auth/register', () => {
  it('is refused with a clear message while registration is off (the default)', async () => {
    await database.client.siteSetting.deleteMany({ where: { groupKey: 'registration' } });
    const testApp = await appWith();
    const email = uniqueEmail('closed');
    const response = await register(testApp, { email });
    expect(response.statusCode).toBe(403);
    expect(errorOf(response)).toEqual({
      code: 'REGISTRATION_CLOSED',
      message: 'New accounts cannot be created right now.',
    });
    expect(await database.client.playerUser.count({ where: { email } })).toBe(0);
    expect(testApp.emails).toEqual([]);
  });

  it('creates an unconfirmed account and emails a 24-hour confirmation link to the website', async () => {
    await setRegistration(true);
    const clock = createManualClock(new Date('2026-12-15T10:00:00.000Z'));
    const testApp = await appWith({ clock });
    const email = uniqueEmail('New.Player').toUpperCase();
    const response = await register(testApp, { email, displayName: '  Pat  ' });

    expect(response.statusCode).toBe(202);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(cookieToken(response)).toBe('');
    const answer = MessageBody.parse(response.json()).data;
    const player = await database.client.playerUser.findFirstOrThrow({
      where: { email: email.toLowerCase() },
    });
    expect(player.displayName).toBe('Pat');
    expect(player.emailVerifiedAt).toBeNull();
    expect(player.passwordHash).toMatch(/^\$argon2id\$/);

    expect(testApp.emails).toHaveLength(1);
    const sent = testApp.emails[0];
    expect(sent?.template).toBe('player-verify-email');
    expect(sent?.to).toBe(email.toLowerCase());
    if (sent?.template !== 'player-verify-email') {
      throw new Error('expected the confirmation email');
    }
    expect(sent.variables.verifyUrl.startsWith(`${TEST_WEB_ORIGIN}/verify-email?token=`)).toBe(
      true,
    );
    expect(sent.variables.expiresAt).toBe('2026-12-16T10:00:00.000Z');
    // The raw token is never stored.
    const stored = await database.client.playerAuthToken.findFirstOrThrow({
      where: { playerUserId: player.id },
    });
    expect(stored.tokenHash).not.toBe(tokenOfLink(sent));
    expect(answer.message).toContain('We have sent you an email');
  });

  it('answers a used email exactly like a new one, and emails the owner instead of creating a second account', async () => {
    await setRegistration(true);
    const existing = await createPlayerUser(database.client, { displayName: 'Owner' });
    const testApp = await appWith();

    const used = await register(testApp, { email: existing.email, password: 'another password 1' });
    const fresh = await register(testApp, { email: uniqueEmail('fresh') });

    expect(used.statusCode).toBe(fresh.statusCode);
    expect(used.json()).toEqual(fresh.json());
    expect(await database.client.playerUser.count({ where: { email: existing.email } })).toBe(1);
    const toOwner = testApp.emails.find((email) => email.to === existing.email);
    expect(toOwner?.template).toBe('player-account-exists');
    if (toOwner?.template !== 'player-account-exists') {
      throw new Error('expected the account-exists email');
    }
    expect(toOwner.variables).toEqual({
      displayName: 'Owner',
      loginUrl: `${TEST_WEB_ORIGIN}/login`,
      forgotPasswordUrl: `${TEST_WEB_ORIGIN}/forgot-password`,
    });
  });

  it('refuses weak passwords and bad input with field messages', async () => {
    await setRegistration(true);
    const testApp = await appWith();
    for (const payload of [
      { email: uniqueEmail('short'), password: 'short1' },
      { email: uniqueEmail('common'), password: 'password1' },
      { email: 'not-an-email' },
      { email: uniqueEmail('noname'), displayName: '   ' },
    ]) {
      const response = await register(testApp, payload);
      expect(response.statusCode).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_ERROR');
    }
  });

  it('refuses a missing or wrong bot-check token with 403, and creates nothing', async () => {
    await setRegistration(true);
    const testApp = await appWith();
    const email = uniqueEmail('bot');
    const missing = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      headers: WEB_ORIGIN_HEADER,
      payload: { email, password: TEST_PLAYER_PASSWORD, displayName: 'Bot' },
    });
    const wrong = await register(testApp, { email, botCheckToken: 'XXXX.WRONG.TOKEN.XXXX' });

    for (const response of [missing, wrong]) {
      expect(response.statusCode).toBe(403);
      expect(errorOf(response).code).toBe('BOT_CHECK_FAILED');
    }
    expect(await database.client.playerUser.count({ where: { email } })).toBe(0);
    expect(testApp.emails).toEqual([]);
  });

  it('refuses a request from another site (CSRF origin check)', async () => {
    await setRegistration(true);
    const testApp = await appWith();
    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      headers: { origin: 'https://evil.example' },
      payload: {
        email: uniqueEmail('csrf'),
        password: TEST_PLAYER_PASSWORD,
        displayName: 'X',
        botCheckToken: BOT_CHECK_TEST_TOKEN,
      },
    });
    expect(response.statusCode).toBe(403);
    expect(errorOf(response).code).toBe('CSRF_FAILED');
  });
});

describe('POST /v1/auth/verify-email', () => {
  it('confirms the email once; the same link then fails', async () => {
    await setRegistration(true);
    const testApp = await appWith();
    const email = uniqueEmail('verify');
    await register(testApp, { email });
    const token = tokenOfLink(testApp.emails[0]);

    const first = await verify(testApp, token);
    expect(first.statusCode).toBe(204);
    const player = await database.client.playerUser.findFirstOrThrow({ where: { email } });
    expect(player.emailVerifiedAt).not.toBeNull();

    const second = await verify(testApp, token);
    expect(second.statusCode).toBe(400);
    expect(errorOf(second)).toEqual({
      code: 'INVALID_TOKEN',
      message: 'This link has expired or was already used. Ask for a new one.',
    });
  });

  it('refuses an expired link', async () => {
    await setRegistration(true);
    const clock = createManualClock(new Date('2026-12-15T10:00:00.000Z'));
    const testApp = await appWith({ clock });
    const email = uniqueEmail('expired');
    await register(testApp, { email });
    clock.advance(DAY_MS + 1_000);
    const response = await verify(testApp, tokenOfLink(testApp.emails[0]));
    expect(response.statusCode).toBe(400);
    expect(errorOf(response).code).toBe('INVALID_TOKEN');
  });

  it('updates a logged-in session at once, and a new link from "resend" replaces the old one', async () => {
    const player = await createPlayerUser(database.client, { isEmailVerified: false });
    const testApp = await appWith();
    const token = await loginToken(testApp, player.email);
    expect((await sessionOf(testApp, token)).player?.isEmailVerified).toBe(false);

    expect((await post(testApp, '/v1/auth/verify-email/resend', token)).statusCode).toBe(204);
    expect((await post(testApp, '/v1/auth/verify-email/resend', token)).statusCode).toBe(204);
    expect(testApp.emails.map((email) => email.template)).toEqual([
      'player-verify-email',
      'player-verify-email',
    ]);
    // Only the newest link works.
    expect((await verify(testApp, tokenOfLink(testApp.emails[0]))).statusCode).toBe(400);
    expect((await verify(testApp, tokenOfLink(testApp.emails[1]))).statusCode).toBe(204);
    expect((await sessionOf(testApp, token)).player?.isEmailVerified).toBe(true);

    // Nothing more to confirm: no email.
    expect((await post(testApp, '/v1/auth/verify-email/resend', token)).statusCode).toBe(204);
    expect(testApp.emails).toHaveLength(2);
  });
});

describe('login, session and logout', () => {
  it('logs in, sets the __Host- session cookie, and the session read returns the player and CSRF token', async () => {
    const player = await createPlayerUser(database.client, { displayName: 'Robin' });
    const testApp = await appWith();
    const response = await login(testApp, player.email.toUpperCase(), TEST_PLAYER_PASSWORD);

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const cookie = response.cookies.find((entry) => entry.name === PLAYER_COOKIE);
    expect(cookie).toMatchObject({ path: '/', httpOnly: true, secure: true, sameSite: 'Lax' });
    // Host-only: a cookie with a Domain would reach every game host (decision 0016).
    expect(cookie?.domain).toBeUndefined();
    expect(cookie?.value).toMatch(/^[\w-]{43}$/);
    // The time left until the session's absolute end: 90 days (minus the moment the request took).
    expect(cookie?.maxAge).toBeGreaterThan(90 * 24 * 60 * 60 - 5);
    expect(cookie?.maxAge).toBeLessThanOrEqual(90 * 24 * 60 * 60);
    const body = LoginBody.parse(response.json()).data;
    expect(body.player).toEqual({
      id: player.id,
      email: player.email,
      displayName: 'Robin',
      isEmailVerified: true,
      preferences: { theme: 'dark' },
    });

    const session = await testApp.app.inject({
      url: '/v1/auth/session',
      cookies: { [PLAYER_COOKIE]: cookie?.value ?? '' },
    });
    expect(session.headers['cache-control']).toBe('no-store');
    expect(SessionBody.parse(session.json()).data).toEqual({
      player: body.player,
      csrfToken: body.csrfToken,
    });
    const row = await database.client.playerUser.findUniqueOrThrow({ where: { id: player.id } });
    expect(row.lastLoginAt).not.toBeNull();
  });

  it('gives one answer for an unknown email, a wrong password and a disabled account', async () => {
    const player = await createPlayerUser(database.client);
    const disabled = await createPlayerUser(database.client, { isActive: false });
    const testApp = await appWith();
    const answers = await Promise.all([
      login(testApp, uniqueEmail('nobody'), TEST_PLAYER_PASSWORD),
      login(testApp, player.email, 'the wrong password'),
      login(testApp, disabled.email, TEST_PLAYER_PASSWORD),
    ]);
    for (const response of answers) {
      expect(response.statusCode).toBe(401);
      expect(errorOf(response)).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'The email or password is not right.',
      });
      expect(cookieToken(response)).toBe('');
    }
  });

  it('lets an unconfirmed account log in, marked as not confirmed', async () => {
    const player = await createPlayerUser(database.client, { isEmailVerified: false });
    const testApp = await appWith();
    const response = await login(testApp, player.email, TEST_PLAYER_PASSWORD);
    expect(response.statusCode).toBe(200);
    expect(LoginBody.parse(response.json()).data.player.isEmailVerified).toBe(false);
  });

  it('answers the session read with nulls for a visitor and for an unknown token', async () => {
    const testApp = await appWith();
    const visitor = await testApp.app.inject({ url: '/v1/auth/session' });
    expect(SessionBody.parse(visitor.json()).data).toEqual({ player: null, csrfToken: null });
    expect(await sessionOf(testApp, 'x'.repeat(43))).toEqual({ player: null, csrfToken: null });
  });

  it('logs out with the CSRF token: the session ends and the cookie is cleared', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const token = await loginToken(testApp, player.email);

    const withoutToken = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: WEB_ORIGIN_HEADER,
      cookies: { [PLAYER_COOKIE]: token },
    });
    expect(withoutToken.statusCode).toBe(403);
    expect(errorOf(withoutToken).code).toBe('CSRF_FAILED');

    const response = await post(testApp, '/v1/auth/logout', token);
    expect(response.statusCode).toBe(204);
    const cleared = response.cookies.find((entry) => entry.name === PLAYER_COOKIE);
    expect(cleared?.value).toBe('');
    expect(await sessionOf(testApp, token)).toEqual({ player: null, csrfToken: null });
    const row = await database.client.playerSession.findFirstOrThrow({
      where: { playerUserId: player.id },
    });
    expect(row.revokedAt).not.toBeNull();

    // Logging out again (or with no session) still answers 204 and clears the cookie.
    const again = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: WEB_ORIGIN_HEADER,
    });
    expect(again.statusCode).toBe(204);
  });

  it('replaces the session the browser already had when it logs in again', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const first = await loginToken(testApp, player.email);
    const second = await login(testApp, player.email, TEST_PLAYER_PASSWORD, first);
    expect(second.statusCode).toBe(200);
    expect(await sessionOf(testApp, first)).toEqual({ player: null, csrfToken: null });
    expect((await sessionOf(testApp, cookieToken(second))).player?.id).toBe(player.id);
  });

  it('ends a session after 30 days without a visit, and after 90 days however active', async () => {
    const player = await createPlayerUser(database.client);
    const clock = createManualClock(new Date('2026-01-01T00:00:00.000Z'));
    const testApp = await appWith({ clock });

    const idle = await loginToken(testApp, player.email);
    clock.advance(29 * DAY_MS);
    // That visit moved "last seen" to day 29; the next one is more than 30 days later.
    expect((await sessionOf(testApp, idle)).player).not.toBeNull();
    clock.advance(30 * DAY_MS + 1_000);
    expect((await sessionOf(testApp, idle)).player).toBeNull();

    const active = await loginToken(testApp, player.email);
    for (let day = 20; day <= 80; day += 20) {
      clock.advance(20 * DAY_MS);
      expect((await sessionOf(testApp, active)).player).not.toBeNull();
    }
    clock.advance(11 * DAY_MS);
    expect((await sessionOf(testApp, active)).player).toBeNull();
  });

  it('logs out everywhere', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const phone = await loginToken(testApp, player.email);
    const laptop = await loginToken(testApp, player.email);
    expect((await post(testApp, '/v1/auth/logout-everywhere', laptop)).statusCode).toBe(204);
    expect((await sessionOf(testApp, phone)).player).toBeNull();
    expect((await sessionOf(testApp, laptop)).player).toBeNull();
  });
});

describe('forgot and reset password', () => {
  it('gives one answer for every email and sends a 30-minute link only to an active account', async () => {
    const player = await createPlayerUser(database.client);
    const disabled = await createPlayerUser(database.client, { isActive: false });
    const clock = createManualClock(new Date('2026-12-15T10:00:00.000Z'));
    const testApp = await appWith({ clock });

    const answers = await Promise.all([
      forgot(testApp, player.email),
      forgot(testApp, disabled.email),
      forgot(testApp, uniqueEmail('nobody')),
    ]);
    const bodies = answers.map((response) => MessageBody.parse(response.json()).data);
    expect(new Set(bodies.map((body) => body.message)).size).toBe(1);
    expect(answers.every((response) => response.statusCode === 200)).toBe(true);
    expect(testApp.emails.map((email) => email.to)).toEqual([player.email]);
    const sent = testApp.emails[0];
    if (sent?.template !== 'player-password-reset') {
      throw new Error('expected the reset email');
    }
    expect(sent.variables.resetUrl.startsWith(`${TEST_WEB_ORIGIN}/reset-password?token=`)).toBe(
      true,
    );
    expect(sent.variables.expiresAt).toBe('2026-12-15T10:30:00.000Z');
  });

  it('sets the new password once, confirms the email and ends every session', async () => {
    const player = await createPlayerUser(database.client, { isEmailVerified: false });
    const testApp = await appWith();
    const session = await loginToken(testApp, player.email);
    await forgot(testApp, player.email);
    const token = tokenOfLink(testApp.emails[0]);

    expect((await reset(testApp, token)).statusCode).toBe(204);
    expect((await sessionOf(testApp, session)).player).toBeNull();
    expect((await login(testApp, player.email, TEST_PLAYER_PASSWORD)).statusCode).toBe(401);
    const after = await login(testApp, player.email, NEW_PASSWORD);
    expect(after.statusCode).toBe(200);
    expect(LoginBody.parse(after.json()).data.player.isEmailVerified).toBe(true);

    const reused = await reset(testApp, token, 'yet another password');
    expect(reused.statusCode).toBe(400);
    expect(errorOf(reused).code).toBe('INVALID_TOKEN');
  });

  it('refuses an expired reset link', async () => {
    const player = await createPlayerUser(database.client);
    const clock = createManualClock(new Date('2026-12-15T10:00:00.000Z'));
    const testApp = await appWith({ clock });
    await forgot(testApp, player.email);
    clock.advance(31 * 60 * 1000);
    expect((await reset(testApp, tokenOfLink(testApp.emails[0]))).statusCode).toBe(400);
  });
});

describe('POST /v1/auth/password/change', () => {
  it('needs the right current password', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const token = await loginToken(testApp, player.email);
    const response = await post(testApp, '/v1/auth/password/change', token, {
      currentPassword: 'not my password',
      newPassword: NEW_PASSWORD,
    });
    expect(response.statusCode).toBe(401);
    expect(errorOf(response).code).toBe('INVALID_CREDENTIALS');
  });

  it('ends my other sessions and gives this one a new token', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const other = await loginToken(testApp, player.email);
    const current = await loginToken(testApp, player.email);
    const response = await post(testApp, '/v1/auth/password/change', current, {
      currentPassword: TEST_PLAYER_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(response.statusCode).toBe(204);
    const renewed = cookieToken(response);
    expect(renewed).not.toBe('');
    expect((await sessionOf(testApp, other)).player).toBeNull();
    expect((await sessionOf(testApp, current)).player).toBeNull();
    expect((await sessionOf(testApp, renewed)).player?.id).toBe(player.id);
    expect((await login(testApp, player.email, NEW_PASSWORD)).statusCode).toBe(200);
  });

  it('is refused without a session', async () => {
    const testApp = await appWith();
    const response = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/password/change',
      headers: WEB_ORIGIN_HEADER,
      payload: { currentPassword: 'x', newPassword: NEW_PASSWORD },
    });
    expect(response.statusCode).toBe(401);
    expect(errorOf(response).code).toBe('UNAUTHENTICATED');
  });
});

describe('admin and player sessions stay apart', () => {
  it('a player cookie means nothing on an admin route', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const token = await loginToken(testApp, player.email);
    for (const cookies of [{ [PLAYER_COOKIE]: token }, { [ADMIN_COOKIE]: token }]) {
      const response = await testApp.app.inject({ url: '/v1/admin/auth/session', cookies });
      expect(response.statusCode).toBe(401);
    }
  });

  it('reads only its own __Host- cookie: the same name without the prefix, or tossed cookies, change nothing', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith();
    const token = await loginToken(testApp, player.email);
    // A game host may set cookies for the parent domain, but never a __Host- one (decision 0016).
    const tossed = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [`tossed_${String(index)}`, 'x'.repeat(100)]),
    );
    const unprefixed = await testApp.app.inject({
      url: '/v1/auth/session',
      cookies: { zappyo_session: token, ...tossed },
    });
    expect(SessionBody.parse(unprefixed.json()).data).toEqual({ player: null, csrfToken: null });
    const flooded = await testApp.app.inject({
      url: '/v1/auth/session',
      cookies: { [PLAYER_COOKIE]: token, ...tossed },
    });
    expect(SessionBody.parse(flooded.json()).data.player?.id).toBe(player.id);
  });

  it('an admin cookie is ignored on a player route', async () => {
    const admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
    const testApp = await appWith();
    const adminToken = admin.token;
    for (const cookies of [{ [ADMIN_COOKIE]: adminToken }, { [PLAYER_COOKIE]: adminToken }]) {
      const session = await testApp.app.inject({ url: '/v1/auth/session', cookies });
      expect(SessionBody.parse(session.json()).data).toEqual({ player: null, csrfToken: null });
    }
    const change = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/password/change',
      headers: playerWriteHeaders(adminToken),
      cookies: { [ADMIN_COOKIE]: adminToken },
      payload: { currentPassword: 'x', newPassword: NEW_PASSWORD },
    });
    expect(change.statusCode).toBe(401);
    expect(errorOf(change).code).toBe('UNAUTHENTICATED');
  });
});

describe('rate limits', () => {
  it('limits logins per email, from any address', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith({
      rateLimits: {
        ...ROOMY_LIMITS,
        'player-login': { limit: 3, windowSeconds: 600, failClosed: true },
      },
    });
    const attempt = (address: string) =>
      testApp.app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        headers: WEB_ORIGIN_HEADER,
        remoteAddress: address,
        payload: { email: player.email, password: 'wrong password!' },
      });
    for (const address of ['198.51.100.1', '198.51.100.2', '198.51.100.3']) {
      expect((await attempt(address)).statusCode).toBe(401);
    }
    const blocked = await attempt('198.51.100.4');
    expect(blocked.statusCode).toBe(429);
    expect(errorOf(blocked).code).toBe('RATE_LIMITED');
  });

  it('limits registrations per address', async () => {
    await setRegistration(true);
    const testApp = await appWith({
      rateLimits: {
        ...ROOMY_LIMITS,
        register: { limit: 2, windowSeconds: 3_600, failClosed: true },
      },
    });
    const address = '198.51.100.50';
    expect((await register(testApp, { email: uniqueEmail('a') }, address)).statusCode).toBe(202);
    expect((await register(testApp, { email: uniqueEmail('b') }, address)).statusCode).toBe(202);
    const blocked = await register(testApp, { email: uniqueEmail('c') }, address);
    expect(blocked.statusCode).toBe(429);
  });

  it('limits reset emails per email address', async () => {
    const player = await createPlayerUser(database.client);
    const testApp = await appWith({
      rateLimits: {
        ...ROOMY_LIMITS,
        'password-reset': { limit: 1, windowSeconds: 3_600, failClosed: true },
      },
    });
    expect((await forgot(testApp, player.email, '198.51.100.76')).statusCode).toBe(200);
    // A second address has its own per-IP allowance, so only the per-email limit can refuse it.
    const fromElsewhere = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/password/forgot',
      headers: WEB_ORIGIN_HEADER,
      remoteAddress: '198.51.100.77',
      payload: { email: player.email },
    });
    expect(fromElsewhere.statusCode).toBe(429);
    expect(testApp.emails).toHaveLength(1);
  });
});
