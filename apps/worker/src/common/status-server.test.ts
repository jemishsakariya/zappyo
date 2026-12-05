import { afterEach, describe, expect, it } from 'vitest';

import { createStatusServer, type StatusServer } from './status-server.js';

let server: StatusServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function start(
  checks: Parameters<typeof createStatusServer>[0],
  timeoutMs?: number,
): Promise<string> {
  server = createStatusServer(checks, timeoutMs);
  const port = await server.listen(0, '127.0.0.1');
  return `http://127.0.0.1:${String(port)}`;
}

describe('the worker status server', () => {
  it('answers live while the process runs', async () => {
    const base = await start([]);
    const response = await fetch(`${base}/health/live`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('is ready when every dependency answers', async () => {
    const base = await start([
      { name: 'database', check: () => Promise.resolve() },
      { name: 'redis', check: () => Promise.resolve('PONG') },
    ]);
    const response = await fetch(`${base}/health/ready`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      dependencies: { database: 'ok', redis: 'ok' },
    });
  });

  it('answers 503 and names the dependency that failed or is too slow', async () => {
    const base = await start(
      [
        { name: 'database', check: () => Promise.reject(new Error('down')) },
        { name: 'redis', check: () => new Promise(() => undefined) },
      ],
      50,
    );
    const response = await fetch(`${base}/health/ready`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unavailable',
      dependencies: { database: 'down', redis: 'down' },
    });
  });

  it('answers 404 for anything else and 405 for other methods', async () => {
    const base = await start([]);
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/health/live`, { method: 'POST' })).status).toBe(405);
  });
});
