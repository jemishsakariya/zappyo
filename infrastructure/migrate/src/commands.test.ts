import { describe, expect, it } from 'vitest';

import { parseCommand, runCommand, type MigrateDependencies } from './commands.js';

const KEY_HEX = 'a'.repeat(64);

const APP_PASSWORD = 'd'.repeat(64);

const SETUP_ENVIRONMENT = {
  DATABASE_URL: 'postgresql://zappyo:secret@postgres:5432/zappyo',
  POSTGRES_APP_PASSWORD: APP_PASSWORD,
  GARAGE_ADMIN_URL: 'http://garage:3903',
  GARAGE_ADMIN_TOKEN: 'g'.repeat(40),
  STORAGE_API_ACCESS_KEY_ID: 'GK000000000000000000000002',
  STORAGE_API_SECRET_ACCESS_KEY: KEY_HEX,
  STORAGE_WORKER_ACCESS_KEY_ID: 'GK000000000000000000000003',
  STORAGE_WORKER_SECRET_ACCESS_KEY: 'b'.repeat(64),
  STORAGE_BACKUP_ACCESS_KEY_ID: 'GK000000000000000000000004',
  STORAGE_BACKUP_SECRET_ACCESS_KEY: 'c'.repeat(64),
  WEB_ORIGIN: 'https://zappyo.games',
  ADMIN_ORIGIN: 'https://admin.zappyo.games',
  STORAGE_ENDPOINT: 'http://garage:3900',
  STORAGE_REGION: 'garage',
  STORAGE_FORCE_PATH_STYLE: 'true',
  STORAGE_MEDIA_PUBLIC_BASE_URL: 'https://assets.zappyo.games',
  GAME_DOMAIN: 'play.zappyo.games',
  GAME_DOMAIN_PROTOCOL: 'https',
};

/** Fake steps that record the order they ran in. */
function recordingDependencies(
  environment: Record<string, string | undefined>,
  failAt?: 'storage' | 'migrations' | 'app-role',
): { dependencies: MigrateDependencies; steps: string[]; lines: string[] } {
  const steps: string[] = [];
  const lines: string[] = [];
  return {
    steps,
    lines,
    dependencies: {
      environment,
      write: (line) => lines.push(line),
      setUpStorage: (config) => {
        steps.push(`storage:${config.appKeys.map((key) => key.name).join('+')}`);
        return failAt === 'storage'
          ? Promise.reject(new Error('Garage is down'))
          : Promise.resolve();
      },
      applyMigrations: (databaseUrl) => {
        steps.push(`migrations:${databaseUrl}`);
        return failAt === 'migrations'
          ? Promise.reject(new Error('migration failed'))
          : Promise.resolve();
      },
      checkMigrations: (databaseUrl) => {
        steps.push(`status:${databaseUrl}`);
        return Promise.resolve();
      },
      setUpAppRole: (databaseUrl, password) => {
        steps.push(`app-role:${databaseUrl}:${password === APP_PASSWORD ? 'password' : 'other'}`);
        return failAt === 'app-role'
          ? Promise.reject(new Error('role setup failed'))
          : Promise.resolve({ created: true });
      },
      seedReferenceData: () => {
        steps.push('reference-data');
        return Promise.resolve();
      },
      seedFirstAdmin: (options) => {
        steps.push(`first-admin:${options.email}:${options.adminOrigin}`);
        return Promise.resolve();
      },
    },
  };
}

describe('parseCommand', () => {
  it('runs setup when no command is given', () => {
    expect(parseCommand(undefined)).toBe('setup');
    expect(parseCommand('first-admin')).toBe('first-admin');
  });

  it('refuses an unknown command, the demo seed included', () => {
    expect(() => parseCommand('seed-demo')).toThrow(/Unknown command "seed-demo"/);
  });
});

describe('runCommand', () => {
  it('prepares storage, migrates, sets up the app role as the owner, then loads the reference data', async () => {
    const run = recordingDependencies(SETUP_ENVIRONMENT);

    await runCommand('setup', run.dependencies);

    expect(run.steps).toEqual([
      'storage:api+worker+backup',
      `migrations:${SETUP_ENVIRONMENT.DATABASE_URL}`,
      `app-role:${SETUP_ENVIRONMENT.DATABASE_URL}:password`,
      'reference-data',
    ]);
    expect(run.lines).toContain('Database: created the app role zappyo_app and its rights.');
    expect(run.lines.join('\n')).not.toContain(APP_PASSWORD);
    expect(run.lines.at(-1)).toBe('Setup finished.');
  });

  it('stops at the first failing step, so the apps never start on a half-ready stack', async () => {
    const storageDown = recordingDependencies(SETUP_ENVIRONMENT, 'storage');
    await expect(runCommand('setup', storageDown.dependencies)).rejects.toThrow('Garage is down');
    expect(storageDown.steps).toEqual(['storage:api+worker+backup']);

    const badMigration = recordingDependencies(SETUP_ENVIRONMENT, 'migrations');
    await expect(runCommand('setup', badMigration.dependencies)).rejects.toThrow(
      'migration failed',
    );
    expect(badMigration.steps).not.toContain('reference-data');
    expect(badMigration.steps.some((step) => step.startsWith('app-role'))).toBe(false);

    const badRole = recordingDependencies(SETUP_ENVIRONMENT, 'app-role');
    await expect(runCommand('setup', badRole.dependencies)).rejects.toThrow('role setup failed');
    expect(badRole.steps).not.toContain('reference-data');
  });

  it('refuses an app password that is missing, short, not URL-safe or the owner password', async () => {
    const refusals = [
      { POSTGRES_APP_PASSWORD: undefined },
      { POSTGRES_APP_PASSWORD: 'short' },
      { POSTGRES_APP_PASSWORD: `${'e'.repeat(30)}@host` },
      {
        DATABASE_URL: `postgresql://zappyo:${APP_PASSWORD}@postgres:5432/zappyo`,
        POSTGRES_APP_PASSWORD: APP_PASSWORD,
      },
    ];
    for (const refusal of refusals) {
      const run = recordingDependencies({ ...SETUP_ENVIRONMENT, ...refusal });

      const failure = runCommand('setup', run.dependencies);

      await expect(failure).rejects.toThrow(/POSTGRES_APP_PASSWORD/);
      await expect(failure).rejects.not.toThrow(/eeeeeeeeee|dddddddddd/);
      expect(run.steps).toEqual([]);
    }
  });

  it('names every missing variable before touching anything', async () => {
    const run = recordingDependencies({ DATABASE_URL: SETUP_ENVIRONMENT.DATABASE_URL });

    await expect(runCommand('setup', run.dependencies)).rejects.toThrow(
      /GARAGE_ADMIN_TOKEN[\s\S]*STORAGE_WORKER_SECRET_ACCESS_KEY[\s\S]*STORAGE_BACKUP_SECRET_ACCESS_KEY[\s\S]*STORAGE_ENDPOINT/,
    );
    expect(run.steps).toEqual([]);
  });

  it('never prints a secret when a variable is wrong', async () => {
    const run = recordingDependencies({
      ...SETUP_ENVIRONMENT,
      STORAGE_API_SECRET_ACCESS_KEY: 'not-hex-but-very-secret',
    });

    const failure = runCommand('setup', run.dependencies);

    await expect(failure).rejects.toThrow(/STORAGE_API_SECRET_ACCESS_KEY/);
    await expect(failure).rejects.not.toThrow(/very-secret/);
  });

  it('invites the first admin only when asked, and only that', async () => {
    const run = recordingDependencies({
      DATABASE_URL: SETUP_ENVIRONMENT.DATABASE_URL,
      ADMIN_ORIGIN: 'https://admin.zappyo.games',
      SEED_ADMIN_EMAIL: 'owner@example.com',
    });

    await runCommand('first-admin', run.dependencies);

    expect(run.steps).toEqual(['first-admin:owner@example.com:https://admin.zappyo.games']);
  });

  it('refuses first-admin without an email', async () => {
    const run = recordingDependencies({
      DATABASE_URL: SETUP_ENVIRONMENT.DATABASE_URL,
      ADMIN_ORIGIN: 'https://admin.zappyo.games',
    });

    await expect(runCommand('first-admin', run.dependencies)).rejects.toThrow(/SEED_ADMIN_EMAIL/);
  });

  it('only checks the migrations for status, with nothing but the database address', async () => {
    const run = recordingDependencies({ DATABASE_URL: SETUP_ENVIRONMENT.DATABASE_URL });

    await runCommand('status', run.dependencies);

    expect(run.steps).toEqual([`status:${SETUP_ENVIRONMENT.DATABASE_URL}`]);
  });

  it('refuses status without a database address', async () => {
    const run = recordingDependencies({});

    await expect(runCommand('status', run.dependencies)).rejects.toThrow(/DATABASE_URL/);
    expect(run.steps).toEqual([]);
  });
});
