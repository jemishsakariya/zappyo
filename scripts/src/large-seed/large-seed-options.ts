/**
 * The options of `pnpm db:seed:large` and the rule that keeps it away from real data: it writes only into a
 * scratch database whose name starts with `zappyo_`, never the database `DATABASE_URL` names, never a test
 * database, and never with `NODE_ENV=production` (kyp/backend/performance.md section 2).
 */
import { parseArgs } from 'node:util';

import { z } from 'zod';

/** What one run of the large seed does. */
export interface LargeSeedOptions {
  /** The scratch database, for example `zappyo_perf`. */
  database: string;
  games: number;
  days: number;
  /** Drop the scratch database first, so a new catalogue can be written. */
  fresh: boolean;
  /** Upload the shared pictures to the media bucket, so tiles and the admin table show images. */
  pictures: boolean;
  /** Only drop the scratch database, then stop. */
  drop: boolean;
  /** Open a session for the load-test admin and print its token (the k6 admin script uses it). */
  adminSession: boolean;
}

const SCRATCH_DATABASE = /^zappyo_[a-z0-9_]{1,40}$/;

const OptionsSchema = z.object({
  database: z
    .string()
    .regex(SCRATCH_DATABASE, 'must be zappyo_ followed by a-z, 0-9 or "_" (a scratch database)'),
  games: z.coerce.number().int().min(1).max(200_000),
  days: z.coerce.number().int().min(1).max(1_100),
  fresh: z.boolean(),
  pictures: z.boolean(),
  drop: z.boolean(),
  adminSession: z.boolean(),
});

/**
 * Reads the command line: `--database`, `--games`, `--days`, `--fresh`, `--pictures`, `--drop` and
 * `--admin-session`.
 */
export function parseLargeSeedOptions(argv: readonly string[]): LargeSeedOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      database: { type: 'string', default: 'zappyo_perf' },
      games: { type: 'string', default: '5000' },
      days: { type: 'string', default: '365' },
      fresh: { type: 'boolean', default: false },
      pictures: { type: 'boolean', default: false },
      drop: { type: 'boolean', default: false },
      'admin-session': { type: 'boolean', default: false },
    },
    strict: true,
  });
  return OptionsSchema.parse({ ...values, adminSession: values['admin-session'] });
}

/**
 * The scratch database's URL, from `DATABASE_URL` with the database name swapped. Throws when the target
 * would be the development database itself or a test database.
 */
export function scratchDatabaseUrl(
  developmentUrl: string,
  database: string,
  environment: { nodeEnv: string; testUrl?: string | undefined },
): string {
  if (environment.nodeEnv === 'production') {
    throw new Error('The large seed is for development only: NODE_ENV is production.');
  }
  const url = new URL(developmentUrl);
  const developmentName = url.pathname.slice(1);
  const testName =
    environment.testUrl === undefined ? null : new URL(environment.testUrl).pathname.slice(1);
  if (database === developmentName) {
    throw new Error(
      `${database} is the development database. Pick a scratch name such as zappyo_perf.`,
    );
  }
  if (testName !== null && (database === testName || database.startsWith(`${testName}_`))) {
    throw new Error(`${database} is a test database. Pick a scratch name such as zappyo_perf.`);
  }
  url.pathname = `/${database}`;
  return url.toString();
}
