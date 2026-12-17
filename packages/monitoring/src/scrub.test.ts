import type { ErrorEvent } from '@sentry/core';
import { describe, expect, it } from 'vitest';

import {
  isSensitiveKey,
  REMOVED,
  scrubEvent,
  scrubHeaders,
  scrubText,
  scrubUrl,
  scrubValue,
} from './scrub.js';

function buildEvent(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
  return { type: undefined, event_id: 'abc', ...overrides };
}

describe('scrubText', () => {
  it('removes email addresses', () => {
    expect(scrubText('No account for Player.One+games@example.co.uk here')).toBe(
      'No account for [email] here',
    );
  });

  it('removes IPv4 and IPv6 addresses', () => {
    expect(scrubText('from 203.0.113.42 and 2001:db8:85a3::8a2e:370:7334 and ::1')).toBe(
      'from [ip] and [ip] and [ip]',
    );
  });

  it('keeps times and timestamps, which look like short IPv6 addresses', () => {
    expect(scrubText('at 08:24:25 on 2026-12-17T08:24:25.589Z')).toBe(
      'at 08:24:25 on 2026-12-17T08:24:25.589Z',
    );
  });

  it('removes query values from URLs and paths in a message', () => {
    expect(
      scrubText(
        'GET https://zappyo.games/search?q=secret+name&page=2 then /v1/games?token=abc failed',
      ),
    ).toBe('GET https://zappyo.games/search?[query] then /v1/games?[query] failed');
  });

  it('removes secrets written out in a message', () => {
    expect(
      scrubText('login failed: password=hunter2, token: abc.def; Authorization: Bearer xyz'),
    ).toBe('login failed: password=[removed], token: [removed]; Authorization: [removed]');
  });

  it('keeps an ordinary message as it is', () => {
    expect(scrubText('Job process-build took longer than 600000 ms.')).toBe(
      'Job process-build took longer than 600000 ms.',
    );
  });
});

describe('scrubUrl', () => {
  it('drops the query string and the fragment', () => {
    expect(scrubUrl('https://zappyo.games/submit-game/verify?token=abc#top')).toBe(
      'https://zappyo.games/submit-game/verify',
    );
  });

  it('removes an email in the path', () => {
    expect(scrubUrl('/v1/players/someone@example.com')).toBe('/v1/players/[email]');
  });
});

describe('isSensitiveKey', () => {
  it.each([
    'authorization',
    'cookie',
    'set-cookie',
    'password',
    'passwordHash',
    'token',
    'accessToken',
    'secret',
    'BOT_CHECK_SECRET_KEY',
    'totpCode',
    'x-api-key',
    'sessionId',
    'x-csrf-token',
    'email',
    'ip',
    'ip_address',
    'X-Forwarded-For',
    'cf-connecting-ip',
  ])('treats %s as sensitive', (key) => {
    expect(isSensitiveKey(key)).toBe(true);
  });

  it.each(['requestId', 'jobId', 'queue', 'description', 'zip', 'route', 'status'])(
    'keeps %s',
    (key) => {
      expect(isSensitiveKey(key)).toBe(false);
    },
  );
});

describe('scrubValue', () => {
  it('removes sensitive keys at every depth and scrubs every string', () => {
    const scrubbed = scrubValue({
      gameId: 'game_1',
      nested: { password: 'p', list: [{ token: 't', note: 'mail a@b.io' }] },
    });

    expect(scrubbed).toEqual({
      gameId: 'game_1',
      nested: { password: REMOVED, list: [{ token: REMOVED, note: 'mail [email]' }] },
    });
  });

  it('drops what is nested too deep to check', () => {
    let deep: Record<string, unknown> = { value: 'bottom' };
    for (let level = 0; level < 10; level += 1) {
      deep = { next: deep };
    }

    expect(JSON.stringify(scrubValue(deep))).not.toContain('bottom');
  });
});

describe('scrubHeaders', () => {
  it('keeps only the allowed headers, under lower-case names', () => {
    expect(
      scrubHeaders({
        Cookie: '__Host-zappyo_session=abc',
        Authorization: 'Bearer abc',
        'X-Forwarded-For': '203.0.113.42',
        Referer: 'https://zappyo.games/search?q=x',
        'User-Agent': 'Mozilla/5.0',
        'X-Request-Id': 'req_1',
      }),
    ).toEqual({ 'user-agent': 'Mozilla/5.0', 'x-request-id': 'req_1' });
  });
});

describe('scrubEvent', () => {
  it('removes cookies, bodies, the environment, query strings and unknown headers from the request', () => {
    const event = buildEvent({
      request: {
        method: 'POST',
        url: 'https://api.zappyo.games/v1/auth/login?next=/account',
        query_string: 'next=/account',
        cookies: { zappyo_session: 'abc' },
        data: { email: 'a@b.io', password: 'p' },
        env: { REMOTE_ADDR: '203.0.113.42' },
        headers: { cookie: 'a=b', authorization: 'Bearer x', 'x-request-id': 'req_9' },
      },
    });

    expect(scrubEvent(event).request).toEqual({
      method: 'POST',
      url: 'https://api.zappyo.games/v1/auth/login',
      headers: { 'x-request-id': 'req_9' },
    });
  });

  it('removes the user, the breadcrumbs and stack-frame variables', () => {
    const event = buildEvent({
      user: { ip_address: '203.0.113.42', email: 'a@b.io' },
      breadcrumbs: [{ message: 'GET /search?q=x' }],
      exception: {
        values: [
          {
            type: 'Error',
            value: 'boom for a@b.io from 203.0.113.42',
            stacktrace: { frames: [{ filename: 'app.js', vars: { password: 'p' } }] },
          },
        ],
      },
    });

    const scrubbed = scrubEvent(event);

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.breadcrumbs).toBeUndefined();
    expect(scrubbed.exception?.values?.[0]?.value).toBe('boom for [email] from [ip]');
    expect(scrubbed.exception?.values?.[0]?.stacktrace?.frames).toEqual([{ filename: 'app.js' }]);
  });

  it('scrubs the message, tags, extra data and contexts', () => {
    const event = buildEvent({
      message: 'failed for a@b.io',
      logentry: { message: 'failed for %s', params: ['a@b.io'] },
      transaction: '/games?search=x',
      tags: { requestId: 'req_1', session: 'abc', path: '/x?y=z' },
      extra: { cookie: 'a=b', detail: { secret: 's', host: '198.51.100.7' } },
      contexts: { job: { name: 'send-email', token: 't' } },
    });

    const scrubbed = scrubEvent(event);

    expect(scrubbed.message).toBe('failed for [email]');
    expect(scrubbed.logentry).toEqual({ message: 'failed for %s', params: ['[email]'] });
    expect(scrubbed.transaction).toBe('/games');
    expect(scrubbed.tags).toEqual({ requestId: 'req_1', session: REMOVED, path: '/x?[query]' });
    expect(scrubbed.extra).toEqual({ cookie: REMOVED, detail: { secret: REMOVED, host: '[ip]' } });
    expect(scrubbed.contexts).toEqual({ job: { name: 'send-email', token: REMOVED } });
  });

  it('does not change the event it is given', () => {
    const event = buildEvent({ message: 'a@b.io', user: { id: '1' } });

    scrubEvent(event);

    expect(event).toEqual(buildEvent({ message: 'a@b.io', user: { id: '1' } }));
  });
});
