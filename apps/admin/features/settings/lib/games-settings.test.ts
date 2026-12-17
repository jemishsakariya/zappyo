import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  DomainLinesSchema,
  GamesSettingsFormSchema,
  GamesSettingsGroupSchema,
  gamesSettingsBody,
  gamesSettingsValuesOf,
} from './games-settings';

function messagesOf(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues.map((issue) => issue.message) ?? [];
}

const WRONG = 'use a domain name such as gamezop.com, without https:// or a path.';

describe('DomainLinesSchema', () => {
  it('gives the domains, trimmed and lowercased, skipping empty lines', () => {
    expect(DomainLinesSchema.parse(' Gamezop.com \n\nplay.example.org\n')).toEqual([
      'gamezop.com',
      'play.example.org',
    ]);
    expect(DomainLinesSchema.parse('')).toEqual([]);
  });

  it('names the line that is not a domain, or is there twice', () => {
    for (const line of ['https://gamezop.com', 'gamezop.com/games', '127.0.0.1', 'localhost']) {
      expect(messagesOf(DomainLinesSchema.safeParse(`a.example.com\n${line}`)), line).toEqual([
        `Line 2: ${WRONG}`,
      ]);
    }
    expect(messagesOf(DomainLinesSchema.safeParse('a.example.com\nA.example.com'))).toEqual([
      'Line 2: a.example.com is there twice.',
    ]);
  });

  it('takes at most 200 domains, and then names no line', () => {
    const domains = (count: number) =>
      Array.from({ length: count }, (_, index) => `d${String(index)}.example.com`).join('\n');
    expect(DomainLinesSchema.safeParse(domains(200)).success).toBe(true);
    expect(messagesOf(DomainLinesSchema.safeParse(`${domains(200)}\nhttps://x.com`))).toEqual([
      'Use at most 200 domains.',
    ]);
  });
});

describe('the Games settings form', () => {
  const values = gamesSettingsValuesOf({
    trustedExternalDomains: ['gamezop.com', 'example.org'],
    keptInactiveBuilds: 5,
    inactiveBuildMinAgeDays: 7,
  });

  it('shows the domains one per line and sends the whole group back, player defaults as loaded', () => {
    const playerDefaults = {
      aspectRatio: '9:16',
      orientation: 'PORTRAIT',
      isFullscreenAllowed: false,
      loadingTimeoutSeconds: 120,
    } as const;
    expect(values.trustedExternalDomains).toBe('gamezop.com\nexample.org');
    expect(
      gamesSettingsBody(GamesSettingsFormSchema.parse(values), { playerDefaults }, null),
    ).toEqual({
      values: {
        trustedExternalDomains: ['gamezop.com', 'example.org'],
        keptInactiveBuilds: 5,
        inactiveBuildMinAgeDays: 7,
        playerDefaults,
      },
      updatedAt: null,
    });
  });

  it('keeps the retention numbers within their limits', () => {
    const errors = (change: Record<string, unknown>) =>
      messagesOf(GamesSettingsFormSchema.safeParse({ ...values, ...change }));
    expect(errors({ keptInactiveBuilds: 0 })).toEqual(['Keep at least 1 version.']);
    expect(errors({ keptInactiveBuilds: 51 })).toEqual(['Keep at most 50 versions.']);
    expect(errors({ keptInactiveBuilds: 2.5 })).toEqual(['Enter a whole number of versions.']);
    expect(errors({ keptInactiveBuilds: null })).toEqual(['Enter a number of versions.']);
    expect(errors({ inactiveBuildMinAgeDays: -1 })).toEqual(['Use 0 days or more.']);
    expect(errors({ inactiveBuildMinAgeDays: 366 })).toEqual(['Use at most 365 days.']);
    expect(errors({ inactiveBuildMinAgeDays: 1.5 })).toEqual(['Enter a whole number of days.']);
    expect(errors({ inactiveBuildMinAgeDays: null })).toEqual(['Enter a number of days.']);
    expect(errors({ keptInactiveBuilds: 1, inactiveBuildMinAgeDays: 0 })).toEqual([]);
    expect(errors({ keptInactiveBuilds: 50, inactiveBuildMinAgeDays: 365 })).toEqual([]);
  });

  it('reads the group as the API answers it, values checked', () => {
    const group = {
      group: 'games',
      values: SETTINGS_DEFAULTS.games,
      secrets: {},
      updatedAt: null,
    };
    expect(GamesSettingsGroupSchema.parse(group)).toEqual({
      values: SETTINGS_DEFAULTS.games,
      updatedAt: null,
    });
    expect(
      GamesSettingsGroupSchema.safeParse({
        ...group,
        values: { ...SETTINGS_DEFAULTS.games, keptInactiveBuilds: 0 },
      }).success,
    ).toBe(false);
  });
});
