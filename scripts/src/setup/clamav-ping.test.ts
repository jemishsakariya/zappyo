import { createServer, type Server } from 'node:net';

import { afterEach, describe, expect, it } from 'vitest';

import { pingClamav } from './clamav-ping.js';

let server: Server | undefined;

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve) ?? resolve(undefined));
  server = undefined;
});

/** A fake clamd that answers every command with `reply`, and records what it was sent. */
async function fakeClamd(reply: string): Promise<{ port: number; received: string[] }> {
  const received: string[] = [];
  server = createServer((socket) => {
    socket.on('data', (chunk) => {
      received.push(chunk.toString('utf8'));
      socket.end(reply);
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('The fake clamd has no TCP port.');
  }
  return { port: address.port, received };
}

describe('pingClamav', () => {
  it('sends zPING and accepts PONG', async () => {
    const clamd = await fakeClamd('PONG\0');
    await expect(pingClamav('127.0.0.1', clamd.port)).resolves.toBeUndefined();
    expect(clamd.received).toEqual(['zPING\0']);
  });

  it('fails on any other answer', async () => {
    const clamd = await fakeClamd('LOADING\0');
    await expect(pingClamav('127.0.0.1', clamd.port)).rejects.toThrow(/instead of PONG/);
  });

  it('fails when nothing listens', async () => {
    const clamd = await fakeClamd('PONG\0');
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
    await expect(pingClamav('127.0.0.1', clamd.port)).rejects.toThrow(/ECONNREFUSED/);
  });
});
