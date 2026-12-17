/**
 * Runs one repeatable job once, now, outside the queue, then exits (kyp/backend/jobs-and-worker.md
 * section 5, BE-0033):
 *
 *   pnpm --filter @zappyo/worker run-job compute-trending    (from source, reading the root .env)
 *   node dist/run-job.js compute-trending                    (a built worker)
 *
 * Only the repeatable jobs: their payload is empty and each is safe to run late, twice, or beside the
 * queue's own run. For operators (scores again after a change of the `analytics` settings) and for the
 * website's browser tests, which score the statistics they seed. Exits 0 when the job finished, 1 when it
 * failed, 2 for an unknown job name.
 */
import { createLogger } from './common/logger/logger.js';
import { openJobServices } from './common/services.js';
import { ConfigError, loadConfig, type Config } from './config/config.js';
import { repeatableJobNamed, SCHEDULES } from './jobs.js';

const name = process.argv[2] ?? '';
const job = repeatableJobNamed(name);
if (job === null) {
  const names = SCHEDULES.map((schedule) => schedule.spec.name).join(', ');
  process.stderr.write(`Usage: run-job <name>. Repeatable jobs: ${names}.\n`);
  process.exit(2);
}

function readConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

const config = readConfigOrExit();
const logger = createLogger({ level: config.log.level });
const open = openJobServices(config, logger);
let exitCode = 0;
try {
  await job.run(
    {
      id: `run-job-${String(Date.now())}`,
      name: job.spec.name,
      data: { payload: {}, requestId: null },
      attemptsMade: 0,
    },
    open.services,
    new AbortController().signal,
  );
} catch (error) {
  logger.error({ err: error, jobName: job.spec.name }, 'the job failed');
  exitCode = 1;
} finally {
  await open.close();
}
process.exit(exitCode);
