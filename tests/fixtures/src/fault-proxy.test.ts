import net from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startFaultProxy, type FaultProxy } from './fault-proxy.js';

let echo: net.Server;
let echoPort: number;
let proxy: FaultProxy;

beforeAll(async () => {
  echo = net.createServer((socket) => socket.pipe(socket));
  await new Promise<void>((resolve) => {
    echo.listen(0, '127.0.0.1', () => resolve());
  });
  const address = echo.address();
  echoPort = typeof address === 'object' && address !== null ? address.port : 0;
  proxy = await startFaultProxy({ host: '127.0.0.1', port: echoPort });
});

afterAll(async () => {
  await proxy.close();
  await new Promise<void>((resolve) => {
    echo.close(() => resolve());
  });
});

/** Connects to the proxy, sends `text` and gives what comes back, or the error code. */
function roundTrip(text: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = net.connect(proxy.port, '127.0.0.1');
    socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? 'ERROR'));
    socket.once('data', (data) => {
      resolve(data.toString());
      socket.end();
    });
    socket.write(text);
  });
}

describe('startFaultProxy', () => {
  it('forwards bytes both ways while started', async () => {
    expect(await roundTrip('ping')).toBe('ping');
  });

  it('cuts open connections and refuses new ones when stopped, as a stopped service does', async () => {
    const open = net.connect(proxy.port, '127.0.0.1');
    await new Promise((resolve) => open.once('connect', resolve));
    const closed = new Promise((resolve) => open.once('close', resolve));
    await proxy.stop();
    await closed;
    expect(await roundTrip('ping')).toBe('ECONNREFUSED');
  });

  it('accepts connections again on the same port when started', async () => {
    await proxy.start();
    expect(await roundTrip('back')).toBe('back');
  });
});
