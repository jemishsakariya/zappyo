/**
 * Starts the real API process (main.ts) and checks it serves requests and stops cleanly on SIGTERM.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const API_ROOT = path.resolve(import.meta.dirname, '..');

/** Ask the system for a port nobody is using. */
async function findFreePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  server.close();
  if (address === null || typeof address === 'string') {
    throw new Error('could not find a free port');
  }
  return address.port;
}

describe('main.ts', () => {
  it('starts, answers requests, and exits with code 0 on SIGTERM', async () => {
    const port = await findFreePort();
    const child = spawn(
      process.execPath,
      ['--conditions=@zappyo/source', '--import', 'tsx', 'src/main.ts'],
      {
        cwd: API_ROOT,
        env: {
          // eslint-disable-next-line no-restricted-properties -- the child needs the parent's PATH and HOME.
          ...process.env,
          NODE_ENV: 'test',
          API_HOST: '127.0.0.1',
          API_PORT: String(port),
          DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused',
          BOT_CHECK_MODE: 'test',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));

    try {
      await expect
        .poll(() => output, { timeout: 20_000, interval: 100 })
        .toContain('Server listening');

      const response = await fetch(`http://127.0.0.1:${port}/health/live`);
      expect(response.status).toBe(200);

      child.kill('SIGTERM');
      const exitArguments: unknown[] = await once(child, 'exit');
      const exitCode = exitArguments[0];

      expect(exitCode).toBe(0);
      expect(output).toContain('shutting down');
      expect(output).toContain('stopped');
      await expect(fetch(`http://127.0.0.1:${port}/health/live`)).rejects.toThrow();
    } finally {
      child.kill('SIGKILL');
    }
  });
});
