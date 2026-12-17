/**
 * A TCP stand-in for a dependency that stops and comes back, for the failure drills (P8-BE-10,
 * kyp/backend/performance.md section 7). Clients connect to the proxy's port; it forwards every byte to the
 * real service. `stop()` acts like the service's container stopping: open connections are cut and new ones
 * are refused (`ECONNREFUSED`). `start()` brings it back on the same port. The shared development services
 * are never stopped, so other people's work is not disturbed.
 */
import net from 'node:net';

export interface FaultProxy {
  /** The port clients connect to, on 127.0.0.1. */
  readonly port: number;
  /** Cuts every open connection and refuses new ones, as a stopped service does. */
  stop(): Promise<void>;
  /** Accepts connections again on the same port. */
  start(): Promise<void>;
  /** Stops for good (end of the test). */
  close(): Promise<void>;
}

function listen(server: net.Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      const address = server.address();
      resolve(typeof address === 'object' && address !== null ? address.port : port);
    });
  });
}

/** Starts a proxy to `target` on a free local port. */
export async function startFaultProxy(target: { host: string; port: number }): Promise<FaultProxy> {
  const open = new Set<net.Socket>();
  // Half-open both ways: a client may finish sending (ClamAV's INSTREAM does) and still read the answer.
  const server = net.createServer({ allowHalfOpen: true }, (client) => {
    const upstream = net.connect({ port: target.port, host: target.host, allowHalfOpen: true });
    open.add(client);
    open.add(upstream);
    const end = (): void => {
      client.destroy();
      upstream.destroy();
      open.delete(client);
      open.delete(upstream);
    };
    client.on('error', end).on('close', end);
    upstream.on('error', end).on('close', end);
    client.pipe(upstream);
    upstream.pipe(client);
  });
  const port = await listen(server, 0);
  let listening = true;

  async function stop(): Promise<void> {
    if (!listening) {
      return;
    }
    listening = false;
    const closed = new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    for (const socket of open) {
      socket.destroy();
    }
    open.clear();
    await closed;
  }

  return {
    port,
    stop,
    async start() {
      if (!listening) {
        await listen(server, port);
        listening = true;
      }
    },
    close: stop,
  };
}
