/**
 * `pnpm run setup` (P1-PL-09): prepares a fresh clone after `docker compose up -d --wait`. Waits for
 * PostgreSQL, Valkey and ClamAV, then generates the Prisma client, creates the storage buckets, applies the
 * migrations and loads the seed. Safe to run again. Type `pnpm run setup`: `pnpm setup` is a pnpm command.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { Redis } from 'ioredis';
import pg from 'pg';

import { readSetupEnv } from './src/lib/env.js';
import { pingClamav } from './src/setup/clamav-ping.js';
import { SETUP_STEPS } from './src/setup/steps.js';
import { waitFor } from './src/setup/wait-for.js';

const ROOT = path.resolve(import.meta.dirname, '..');

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

if (!existsSync(path.join(ROOT, '.env'))) {
  say('There is no .env file. Copy the example first:  cp .env.example .env');
  process.exit(1);
}

const env = readSetupEnv();

say('Waiting for PostgreSQL…');
await waitFor('PostgreSQL', async () => {
  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  try {
    await client.connect();
    await client.query('SELECT 1');
  } finally {
    await client.end().catch(() => undefined);
  }
});

say('Waiting for Valkey…');
await waitFor('Valkey', async () => {
  const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 0 });
  try {
    await redis.connect();
    await redis.ping();
  } finally {
    redis.disconnect();
  }
});

say('Waiting for ClamAV (it loads its virus database first, up to a minute)…');
await waitFor('ClamAV', () => pingClamav(env.CLAMAV_HOST, env.CLAMAV_PORT), { timeoutMs: 180_000 });

for (const [index, step] of SETUP_STEPS.entries()) {
  say(`\n[${String(index + 1)}/${String(SETUP_STEPS.length)}] ${step.title}`);
  const result = spawnSync('pnpm', ['run', '--silent', step.script], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    say(
      `\nSetup stopped: \`pnpm run ${step.script}\` failed. Fix the problem above and run it again.`,
    );
    process.exit(result.status ?? 1);
  }
}

say('\nSetup finished. Start everything with `pnpm dev`.');
