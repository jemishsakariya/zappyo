import { describe, expect, it } from 'vitest';

import { checkMonitoringConfig } from './config.js';

describe('checkMonitoringConfig', () => {
  it('turns error tracking off when no DSN is set, the default for local runs and tests', () => {
    expect(checkMonitoringConfig({ SENTRY_DSN: '' }, 'development')).toEqual({
      success: true,
      config: { dsn: null, environment: 'development', release: null },
    });
  });

  it('reads the DSN, the environment and the release', () => {
    expect(
      checkMonitoringConfig(
        {
          SENTRY_DSN: 'https://public@o1.ingest.sentry.io/2',
          SENTRY_ENVIRONMENT: 'staging',
          SENTRY_RELEASE: '4cfc7bb',
        },
        'production',
      ),
    ).toEqual({
      success: true,
      config: {
        dsn: 'https://public@o1.ingest.sentry.io/2',
        environment: 'staging',
        release: '4cfc7bb',
      },
    });
  });

  it('names every wrong variable and never its value', () => {
    const result = checkMonitoringConfig(
      {
        SENTRY_DSN: 'https://secret-looking-value@',
        SENTRY_ENVIRONMENT: 'Prod uction',
        SENTRY_RELEASE: 'a b',
      },
      'production',
    );

    expect(result.success).toBe(false);
    expect(result.success ? [] : result.problems.map((problem) => problem.variable)).toEqual([
      'SENTRY_DSN',
      'SENTRY_ENVIRONMENT',
      'SENTRY_RELEASE',
    ]);
    expect(JSON.stringify(result)).not.toContain('secret-looking-value');
  });
});
