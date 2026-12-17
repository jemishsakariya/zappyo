/**
 * The real API, started as its own process for a worker test that drives the whole analytics path
 * (P7-PL-02): the test posts events to the API's real routes, runs the worker's jobs, and reads the API's
 * real reports. The API runs from source (`tsx`, as `pnpm dev` does) on a free local port, with the test
 * file's own database and the environment of the test run (the root .env), plus what the test chooses.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import path from 'node:path';

import { inject } from 'vitest';

const API_FOLDER = path.resolve(import.meta.dirname, '../../../api');
const TSX = path.join(API_FOLDER, 'node_modules/.bin/tsx');

/** How long the API may take to start: `tsx` compiles its source on the way. */
const START_TIMEOUT_MS = 90_000;
const STOP_TIMEOUT_MS = 15_000;
/** The last lines the API wrote, shown when it does not start. */
const KEPT_OUTPUT_LINES = 40;

export interface ApiServer {
  /** `http://127.0.0.1:<port>`. */
  readonly url: string;
  /** Stops the API and waits for its process to end. */
  stop(): Promise<void>;
}

export interface ApiServerOptions {
  /** The test file's own database (`useTestDatabase().url`). */
  databaseUrl: string;
  /** Variables on top of the test run's environment (`NODE_ENV`, origins, secrets, …). */
  environment: Record<string, string>;
}

/** A port nobody listens on now. */
async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  server.close();
  await once(server, 'close');
  if (address === null || typeof address === 'string') {
    throw new Error('No local port was given.');
  }
  return address.port;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits until the API answers its liveness check, or fails with what it wrote. */
async function waitUntilLive(url: string, child: ChildProcess, output: string[]): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The API stopped while starting:\n${output.join('')}`);
    }
    try {
      const response = await fetch(`${url}/health/live`);
      if (response.ok) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    await sleep(250);
  }
  throw new Error(`The API did not start in time:\n${output.join('')}`);
}

/** Starts the API and waits until it answers. */
export async function startApiServer({
  databaseUrl,
  environment,
}: ApiServerOptions): Promise<ApiServer> {
  const port = await freePort();
  const url = `http://127.0.0.1:${String(port)}`;
  const child = spawn(TSX, ['--conditions=@zappyo/source', 'src/main.ts'], {
    cwd: API_FOLDER,
    env: {
      ...inject('processEnvironment'),
      ...environment,
      API_HOST: '127.0.0.1',
      API_PORT: String(port),
      DATABASE_URL: databaseUrl,
      DATABASE_POOL_MAX: '4',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output: string[] = [];
  const keep = (chunk: Buffer) => {
    output.push(chunk.toString());
    output.splice(0, Math.max(0, output.length - KEPT_OUTPUT_LINES));
  };
  child.stdout?.on('data', keep);
  child.stderr?.on('data', keep);

  async function stop(): Promise<void> {
    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
    try {
      await exited;
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    await waitUntilLive(url, child, output);
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, stop };
}
