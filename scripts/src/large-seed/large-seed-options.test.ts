import { describe, expect, it } from 'vitest';

import { parseLargeSeedOptions, scratchDatabaseUrl } from './large-seed-options.js';

const DEVELOPMENT_URL = 'postgresql://zappyo:zappyo-local@localhost:5432/zappyo';
const TEST_URL = 'postgresql://zappyo:zappyo-local@localhost:5432/zappyo_test';

describe('parseLargeSeedOptions', () => {
  it('writes 5,000 games and a year of summaries into zappyo_perf by default', () => {
    expect(parseLargeSeedOptions([])).toEqual({
      database: 'zappyo_perf',
      games: 5_000,
      days: 365,
      fresh: false,
      pictures: false,
      drop: false,
      adminSession: false,
    });
  });

  it('reads every option', () => {
    expect(
      parseLargeSeedOptions([
        '--database',
        'zappyo_admin_check',
        '--games',
        '20000',
        '--days',
        '30',
        '--fresh',
        '--pictures',
        '--admin-session',
      ]),
    ).toEqual({
      database: 'zappyo_admin_check',
      games: 20_000,
      days: 30,
      fresh: true,
      pictures: true,
      drop: false,
      adminSession: true,
    });
  });

  it.each([
    ['a name without the zappyo_ start', ['--database', 'perf']],
    ['a name with other characters', ['--database', 'zappyo_perf; DROP']],
    ['no games', ['--games', '0']],
    ['too many games', ['--games', '200001']],
    ['a part of a game', ['--games', '10.5']],
    ['too many days', ['--days', '1101']],
  ])('refuses %s', (_name, argv) => {
    expect(() => parseLargeSeedOptions(argv)).toThrow();
  });

  it('refuses an option it does not know', () => {
    expect(() => parseLargeSeedOptions(['--production'])).toThrow();
  });
});

describe('scratchDatabaseUrl', () => {
  it('swaps only the database name of DATABASE_URL', () => {
    expect(
      scratchDatabaseUrl(DEVELOPMENT_URL, 'zappyo_perf', {
        nodeEnv: 'development',
        testUrl: TEST_URL,
      }),
    ).toBe('postgresql://zappyo:zappyo-local@localhost:5432/zappyo_perf');
  });

  it('refuses the development database itself', () => {
    expect(() =>
      scratchDatabaseUrl('postgresql://zappyo:x@localhost:5432/zappyo_dev', 'zappyo_dev', {
        nodeEnv: 'development',
      }),
    ).toThrow('development database');
  });

  it.each(['zappyo_test', 'zappyo_test_template', 'zappyo_test_1a2b'])(
    'refuses the test database %s',
    (name) => {
      expect(() =>
        scratchDatabaseUrl(DEVELOPMENT_URL, name, { nodeEnv: 'test', testUrl: TEST_URL }),
      ).toThrow('test database');
    },
  );

  it('refuses to run with NODE_ENV=production', () => {
    expect(() =>
      scratchDatabaseUrl(DEVELOPMENT_URL, 'zappyo_perf', { nodeEnv: 'production' }),
    ).toThrow('production');
  });
});
