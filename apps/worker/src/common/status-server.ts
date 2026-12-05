/**
 * The worker's small status server (kyp/deployment.md section 9): the same two answers as the API, for the
 * Docker health check and monitoring. It listens on the loopback address unless told otherwise, so only
 * the machine (or the container) itself can ask.
 *
 * - `GET /health/live`: the process is running.
 * - `GET /health/ready`: the database and Redis answer, so jobs can run. `503` when one does not.
 */
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface StatusCheck {
  name: string;
  check: () => Promise<unknown>;
}

/** A dependency that does not answer within this time counts as down. */
const CHECK_TIMEOUT_MS = 2_000;

async function stateOf({ check }: StatusCheck, timeoutMs: number): Promise<'ok' | 'down'> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'down'>((resolve) => {
    timer = setTimeout(() => resolve('down'), timeoutMs);
  });
  const result = check().then(
    () => 'ok' as const,
    () => 'down' as const,
  );
  try {
    return await Promise.race([result, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

export interface StatusServer {
  /** Starts listening; resolves with the port (useful with port `0`). */
  listen(port: number, host: string): Promise<number>;
  close(): Promise<void>;
}

export function createStatusServer(
  checks: readonly StatusCheck[],
  timeoutMs = CHECK_TIMEOUT_MS,
): StatusServer {
  const server: Server = createServer((request, response) => {
    if (request.method !== 'GET') {
      sendJson(response, 405, { status: 'method not allowed' });
      return;
    }
    if (request.url === '/health/live') {
      sendJson(response, 200, { status: 'ok' });
      return;
    }
    if (request.url === '/health/ready') {
      void Promise.all(checks.map((check) => stateOf(check, timeoutMs))).then((states) => {
        const isReady = states.every((state) => state === 'ok');
        sendJson(response, isReady ? 200 : 503, {
          status: isReady ? 'ok' : 'unavailable',
          dependencies: Object.fromEntries(
            checks.map((check, index) => [check.name, states[index] ?? 'down']),
          ),
        });
      });
      return;
    }
    sendJson(response, 404, { status: 'not found' });
  });

  return {
    listen(port, host) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          const address: AddressInfo | string | null = server.address();
          resolve(typeof address === 'object' && address !== null ? address.port : port);
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      });
    },
  };
}
