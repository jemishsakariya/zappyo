/**
 * P8-BE-03: what a signed-in player can and cannot do from the internet. A player session opens no admin
 * route, no change goes through without the session's CSRF token and the site's own Origin, and one player
 * never reaches another's account. Player routes take no player id (`/v1/me/…`, `/v1/auth/…`): the session
 * alone says whose data it is, so "another player's data" is tried by mixing two players' cookies and
 * tokens.
 *
 * Needs two accounts (OUTSIDE_ACCESS_PLAYERS). `register` signs two up first, which only a stack whose bot
 * check is in test mode accepts; that is never production.
 */
import { randomBytes } from 'node:crypto';

import { beforeAll, describe, expect, it } from 'vitest';

import { readOutsideTarget, type PlayerCredentials } from './config/target.js';
import { send, type HttpAnswer } from './support/http.js';

const target = readOutsideTarget();
const { hosts, players } = target;
const webOrigin = `https://${hosts.web}`;
const adminOrigin = `https://${hosts.admin}`;

/** The bot-check token the API's test mode accepts (decision 0029). */
const TEST_BOT_CHECK_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

interface SignedInPlayer {
  email: string;
  cookie: string;
  csrfToken: string;
  /** The Set-Cookie lines of the login answer, attributes included. */
  setCookie: readonly string[];
}

function json(body: unknown): { body: string; headers: Record<string, string> } {
  return { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } };
}

function dataOf(answer: HttpAnswer): Record<string, unknown> {
  const parsed: unknown = JSON.parse(answer.body);
  if (typeof parsed !== 'object' || parsed === null || !('data' in parsed)) {
    throw new Error(`Unexpected answer (${String(answer.status)}): ${answer.body.slice(0, 200)}`);
  }
  const { data } = parsed;
  if (typeof data !== 'object' || data === null) {
    throw new Error('The answer has no data object.');
  }
  return Object.fromEntries(Object.entries(data));
}

async function register(): Promise<PlayerCredentials> {
  const credentials = {
    email: `outside-${randomBytes(6).toString('hex')}@example.com`,
    password: `Zp-${randomBytes(18).toString('hex')}`,
  };
  const request = json({
    ...credentials,
    displayName: 'Outside check',
    botCheckToken: TEST_BOT_CHECK_TOKEN,
  });
  const answer = await send(target, hosts.web, '/api/v1/auth/register', {
    method: 'POST',
    body: request.body,
    headers: { ...request.headers, origin: webOrigin },
  });
  if (answer.status !== 202) {
    throw new Error(`Sign-up failed (${String(answer.status)}): ${answer.body.slice(0, 200)}`);
  }
  return credentials;
}

async function logIn({ email, password }: PlayerCredentials): Promise<SignedInPlayer> {
  const request = json({ email, password });
  const answer = await send(target, hosts.web, '/api/v1/auth/login', {
    method: 'POST',
    body: request.body,
    headers: { ...request.headers, origin: webOrigin },
  });
  if (answer.status !== 200) {
    throw new Error(`Login failed (${String(answer.status)}): ${answer.body.slice(0, 200)}`);
  }
  const { csrfToken } = dataOf(answer);
  if (typeof csrfToken !== 'string') {
    throw new Error('The login answer has no CSRF token.');
  }
  return {
    email,
    cookie: answer.cookies.join('; '),
    csrfToken,
    setCookie: answer.headers['set-cookie'] ?? [],
  };
}

async function sessionEmailOf(cookie: string): Promise<string | null> {
  const answer = await send(target, hosts.web, '/api/v1/auth/session', { headers: { cookie } });
  expect(answer.status).toBe(200);
  const { player } = dataOf(answer);
  if (typeof player !== 'object' || player === null || !('email' in player)) {
    return null;
  }
  return typeof player.email === 'string' ? player.email : null;
}

/** Rename the player: a harmless change that needs the session, the CSRF token and the website's Origin. */
function rename(
  cookie: string,
  headers: Record<string, string>,
  host = hosts.web,
): Promise<HttpAnswer> {
  const request = json({ displayName: 'Outside check renamed' });
  return send(target, host, '/api/v1/auth/account', {
    method: 'PATCH',
    body: request.body,
    headers: { ...request.headers, cookie, ...headers },
  });
}

describe.skipIf(players === undefined)('a signed-in player', () => {
  let first: SignedInPlayer;
  let second: SignedInPlayer;

  beforeAll(async () => {
    const accounts = players === 'register' ? [await register(), await register()] : players;
    const [firstAccount, secondAccount] = accounts ?? [];
    if (firstAccount === undefined || secondAccount === undefined) {
      throw new Error('Two player accounts are needed.');
    }
    first = await logIn(firstAccount);
    second = await logIn(secondAccount);
  });

  it('opens no admin route, on either host', async () => {
    for (const host of [hosts.admin, hosts.web]) {
      for (const path of ['/api/v1/admin/auth/session', '/api/v1/admin/developers']) {
        const answer = await send(target, host, path, { headers: { cookie: first.cookie } });
        expect([401, 403], `${host}${path}`).toContain(answer.status);
      }
    }
    const change = await send(target, hosts.admin, '/api/v1/admin/settings', {
      method: 'PATCH',
      body: '{}',
      headers: {
        'content-type': 'application/json',
        cookie: first.cookie,
        origin: adminOrigin,
        'x-csrf-token': first.csrfToken,
      },
    });
    expect([401, 403, 404]).toContain(change.status);
  });

  it('changes nothing without the CSRF token or from another origin', async () => {
    const noToken = await rename(first.cookie, { origin: webOrigin });
    const otherOrigin = await rename(first.cookie, {
      origin: 'https://attacker.example',
      'x-csrf-token': first.csrfToken,
    });
    const gameOrigin = await rename(first.cookie, {
      origin: `https://${target.sampleGameKey}.${hosts.gameDomain}`,
      'x-csrf-token': first.csrfToken,
    });
    const noOrigin = await rename(first.cookie, { 'x-csrf-token': first.csrfToken });

    for (const answer of [noToken, otherOrigin, gameOrigin, noOrigin]) {
      expect(answer.status).toBe(403);
      expect(answer.body).toContain('CSRF_FAILED');
    }
    // The same request with both is accepted, so the refusals above are the CSRF rule at work.
    const allowed = await rename(first.cookie, {
      origin: webOrigin,
      'x-csrf-token': first.csrfToken,
    });
    expect(allowed.status).toBe(200);
  });

  // Game hosts share the registered domain with the website (decision 0039), so a cookie the website set
  // for the whole domain would reach every game. `__Host-` makes the browser refuse a Domain attribute.
  it('keeps the session cookie to the website host alone', () => {
    expect(first.setCookie.length).toBeGreaterThan(0);
    for (const line of first.setCookie) {
      expect(line).toMatch(/^__Host-/);
      expect(line).toMatch(/;\s*Secure/i);
      expect(line).toMatch(/;\s*Path=\//i);
      expect(line).not.toMatch(/;\s*Domain=/i);
    }
  });

  it('never reaches another player’s account', async () => {
    expect(await sessionEmailOf(first.cookie)).toBe(first.email);
    expect(await sessionEmailOf(second.cookie)).toBe(second.email);

    // The second player's session with the first player's CSRF token: refused.
    const mixed = await rename(second.cookie, {
      origin: webOrigin,
      'x-csrf-token': first.csrfToken,
    });
    expect(mixed.status).toBe(403);

    // A made-up session cookie is nobody's session.
    const [name] = first.cookie.split('=');
    const forged = `${name ?? ''}=${randomBytes(32).toString('base64url')}`;
    expect(await sessionEmailOf(forged)).toBeNull();
  });

  it('keeps the library behind a session', async () => {
    const anonymous = await send(target, hosts.web, '/api/v1/me/favorites');

    expect(anonymous.status).toBe(401);
  });
});
