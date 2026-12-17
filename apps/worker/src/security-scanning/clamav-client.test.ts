/**
 * The ClamAV client against a fake daemon, for the answers the real one gives only in rare situations.
 */
import { once } from 'node:events';
import { createServer, type Socket } from 'node:net';
import { Readable } from 'node:stream';

import { afterEach, describe, expect, it } from 'vitest';

import {
  createClamavClient,
  ScanLimitError,
  ScannerUnavailableError,
  verdictOf,
  versionOf,
  type ClamavClient,
} from './clamav-client.js';

const servers: ReturnType<typeof createServer>[] = [];
const sockets: Socket[] = [];
afterEach(async () => {
  // A server closes only once its connections have; the silent-daemon test leaves one open.
  for (const socket of sockets.splice(0)) {
    socket.destroy();
  }
  await Promise.all(
    servers.splice(0).map(async (server) => {
      server.close();
      await once(server, 'close');
    }),
  );
});

/** A fake clamd that does `onConnection` with every connection; resolves with a client for it. */
async function fakeDaemon(
  onConnection: (socket: Socket) => void,
  timeoutMs = 2_000,
): Promise<ClamavClient> {
  const server = createServer((socket) => {
    sockets.push(socket);
    onConnection(socket);
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('The fake daemon has no TCP port.');
  }
  return createClamavClient({ host: '127.0.0.1', port: address.port, timeoutMs });
}

function bytes(size: number): Readable {
  return Readable.from([Buffer.alloc(size, 1)]);
}

describe('verdictOf', () => {
  it('reads clean and infected answers', () => {
    expect(verdictOf('stream: OK')).toEqual({ status: 'CLEAN' });
    expect(verdictOf('stream: Win.Test.EICAR_HDB-1 FOUND')).toEqual({
      status: 'INFECTED',
      signature: 'Win.Test.EICAR_HDB-1',
    });
  });

  it('treats a passed limit as "not scanned", never as clean or infected', () => {
    expect(() => verdictOf('stream: Heuristics.Limits.Exceeded.MaxFileSize FOUND')).toThrow(
      ScanLimitError,
    );
    expect(() => verdictOf('INSTREAM size limit exceeded. ERROR')).toThrow(ScanLimitError);
  });

  it('treats anything else as "unavailable"', () => {
    expect(() => verdictOf('stream: lstat() failed. ERROR')).toThrow(ScannerUnavailableError);
    expect(() => verdictOf('UNKNOWN COMMAND')).toThrow(ScannerUnavailableError);
  });
});

describe('versionOf', () => {
  it('reads the engine, the signature number and when the signatures were built (UTC)', () => {
    expect(versionOf('ClamAV 1.4.1/27482/Tue Dec 16 08:23:02 2026')).toEqual({
      engine: '1.4.1',
      signaturesVersion: 27482,
      signaturesBuiltAt: new Date('2026-12-16T08:23:02Z'),
    });
    expect(versionOf('ClamAV 1.4.1/27482/Sat Nov  7 21:00:00 2026').signaturesBuiltAt).toEqual(
      new Date('2026-11-07T21:00:00Z'),
    );
  });

  it('reads a daemon without signatures', () => {
    expect(versionOf('ClamAV 1.4.1')).toEqual({
      engine: '1.4.1',
      signaturesVersion: null,
      signaturesBuiltAt: null,
    });
  });

  it('treats anything else as "unavailable"', () => {
    expect(() => versionOf('UNKNOWN COMMAND')).toThrow(ScannerUnavailableError);
  });
});

describe('the ClamAV client with a fake daemon', () => {
  it('sends zVERSION and reads the answer', async () => {
    const received: Buffer[] = [];
    const client = await fakeDaemon((socket) => {
      socket.on('data', (chunk: Buffer) => received.push(chunk));
      socket.on('end', () => socket.end('ClamAV 1.4.1/27482/Tue Dec 16 08:23:02 2026\0'));
    });

    expect((await client.version()).signaturesVersion).toBe(27482);
    expect(Buffer.concat(received).toString()).toBe('zVERSION\0');
  });

  it('sends the INSTREAM framing: command, length-prefixed chunks, zero length', async () => {
    const received: Buffer[] = [];
    const client = await fakeDaemon((socket) => {
      socket.on('data', (chunk: Buffer) => received.push(chunk));
      socket.on('end', () => socket.end('stream: OK\0'));
    });
    expect(await client.scanStream(bytes(100_000))).toEqual({ status: 'CLEAN' });

    const sent = Buffer.concat(received);
    expect(sent.subarray(0, 10).toString()).toBe('zINSTREAM\0');
    let position = 10;
    let total = 0;
    for (;;) {
      const length = sent.readUInt32BE(position);
      position += 4 + length;
      total += length;
      if (length === 0) {
        break;
      }
      expect(length).toBeLessThanOrEqual(64 * 1024);
    }
    expect(total).toBe(100_000);
    expect(position).toBe(sent.length);
  });

  it('reads a limit answer sent before the stream ended', async () => {
    const client = await fakeDaemon((socket) => {
      socket.once('data', () => {
        socket.end('INSTREAM size limit exceeded. ERROR\0');
        socket.destroySoon();
      });
    });
    await expect(client.scanStream(bytes(5_000_000))).rejects.toBeInstanceOf(ScanLimitError);
  });

  it('says "unavailable" when the daemon hangs up without an answer', async () => {
    const client = await fakeDaemon((socket) => {
      socket.destroy();
    });
    await expect(client.scanStream(bytes(10))).rejects.toBeInstanceOf(ScannerUnavailableError);
  });

  it('says "unavailable" when the daemon never answers', async () => {
    const client = await fakeDaemon(() => {
      // Accepts and stays silent.
    }, 300);
    await expect(client.scanStream(bytes(10))).rejects.toThrow(
      /did not answer: no answer within 300 ms/,
    );
  });

  it('refuses a PING answer other than PONG', async () => {
    const client = await fakeDaemon((socket) => {
      socket.end('PANG\0');
    });
    await expect(client.ping()).rejects.toBeInstanceOf(ScannerUnavailableError);
  });
});
