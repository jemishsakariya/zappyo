/**
 * Runs the Next.js CLI with the repository's root `.env` loaded, so local development has one environment
 * file for every app. Variables already set (CI, Docker, production) win over the file. `NODE_ENV` is never
 * taken from the file: Next.js sets it for each command (`dev`, `build`, `start`). Telemetry is off: the
 * app sends nothing to outside services. (The website has the same launcher in apps/web/scripts.)
 */
/* eslint-disable no-restricted-properties -- a launcher, not app code: it prepares the environment. */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';

const rootEnvFile = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(rootEnvFile)) {
  const values = parseEnv(readFileSync(rootEnvFile, 'utf8'));
  for (const [name, value] of Object.entries(values)) {
    if (name !== 'NODE_ENV' && process.env[name] === undefined) {
      process.env[name] = value;
    }
  }
}
process.env.NEXT_TELEMETRY_DISABLED = '1';

const nextCli = createRequire(import.meta.url).resolve('next/dist/bin/next');
const child = spawn(process.execPath, [nextCli, ...process.argv.slice(2)], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code, signal) => {
  process.exitCode = signal === null ? (code ?? 1) : 1;
});
