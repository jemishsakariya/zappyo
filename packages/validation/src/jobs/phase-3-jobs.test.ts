import { describe, expect, it } from 'vitest';

import { REVALIDATE_JOB_MAX_TAGS, REVALIDATE_WEB_CACHE, SEND_EMAIL } from './index.js';

describe('revalidate-web-cache', () => {
  it('carries a list of tags and nothing else', () => {
    const parse = (payload: unknown) => REVALIDATE_WEB_CACHE.payload.safeParse(payload).success;
    expect(parse({ tags: ['home', 'game:car-racing'] })).toBe(true);
    expect(parse({ tags: [] })).toBe(false);
    expect(parse({ tags: [''] })).toBe(false);
    expect(parse({ tags: ['home'], url: 'https://elsewhere.example' })).toBe(false);
    expect(parse({ tags: Array.from({ length: REVALIDATE_JOB_MAX_TAGS }, () => 'home') })).toBe(
      true,
    );
    expect(parse({ tags: Array.from({ length: REVALIDATE_JOB_MAX_TAGS + 1 }, () => 'home') })).toBe(
      false,
    );
  });

  it('runs on the maintenance queue and is retried while the website restarts', () => {
    expect(REVALIDATE_WEB_CACHE.queue).toBe('maintenance');
    expect(REVALIDATE_WEB_CACHE.attempts).toBeGreaterThan(1);
    expect(REVALIDATE_WEB_CACHE.jobId).toBeUndefined();
  });
});

describe('player emails', () => {
  const parse = (payload: unknown) => SEND_EMAIL.payload.safeParse(payload).success;

  it('accepts the three player templates with their variables', () => {
    expect(
      parse({
        template: 'player-verify-email',
        to: 'pat@example.com',
        dedupeKey: 'player-verify-email:1',
        variables: {
          displayName: 'Pat',
          verifyUrl: 'https://zappyo.test/verify-email?token=a',
          expiresAt: '2026-12-16T10:00:00.000Z',
        },
      }),
    ).toBe(true);
    expect(
      parse({
        template: 'player-password-reset',
        to: 'pat@example.com',
        dedupeKey: 'player-password-reset:1',
        variables: {
          displayName: 'Pat',
          resetUrl: 'https://zappyo.test/reset-password?token=a',
          expiresAt: '2026-12-16T10:00:00.000Z',
        },
      }),
    ).toBe(true);
    expect(
      parse({
        template: 'player-account-exists',
        to: 'pat@example.com',
        dedupeKey: 'player-account-exists:1:2',
        variables: {
          displayName: 'Pat',
          loginUrl: 'https://zappyo.test/login',
          forgotPasswordUrl: 'https://zappyo.test/forgot-password',
        },
      }),
    ).toBe(true);
  });

  it('refuses a template with the variables of another', () => {
    expect(
      parse({
        template: 'player-verify-email',
        to: 'pat@example.com',
        dedupeKey: 'x',
        variables: {
          displayName: 'Pat',
          resetUrl: 'https://zappyo.test/reset-password?token=a',
          expiresAt: '2026-12-16T10:00:00.000Z',
        },
      }),
    ).toBe(false);
  });
});
