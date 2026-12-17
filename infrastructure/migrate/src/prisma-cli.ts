/**
 * Runs the Prisma CLI that this image carries (`prisma migrate deploy` and `prisma migrate status`). The CLI reads `prisma.config.ts`
 * next to this package's root, which the Dockerfile copies from packages/database with the schema and the
 * migrations. Only this image has the CLI: the API and worker images do not (decision 0031 section 3).
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The folder that holds `prisma.config.ts` and `prisma/` in the image: the package root. */
const PACKAGE_ROOT = path.resolve(import.meta.dirname, '..');

/**
 * Apply every migration not yet applied. `environment` is the process's own (PATH and the like, from the
 * config module); the database address is always the checked one. Rejects when the CLI fails.
 */
export function applyMigrations(
  databaseUrl: string,
  environment: Record<string, string | undefined>,
): Promise<void> {
  return runMigrateCommand('deploy', databaseUrl, environment);
}

/**
 * Check that every migration is applied, changing nothing. Rejects when one is missing or the database
 * cannot be reached.
 */
export function checkMigrations(
  databaseUrl: string,
  environment: Record<string, string | undefined>,
): Promise<void> {
  return runMigrateCommand('status', databaseUrl, environment);
}

function runMigrateCommand(
  command: 'deploy' | 'status',
  databaseUrl: string,
  environment: Record<string, string | undefined>,
): Promise<void> {
  const cli = fileURLToPath(import.meta.resolve('prisma/build/index.js'));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'migrate', command], {
      cwd: PACKAGE_ROOT,
      env: { ...environment, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`prisma migrate ${command} failed (exit code ${String(code)}).`));
    });
  });
}
