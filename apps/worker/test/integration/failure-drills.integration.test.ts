/**
 * P8-BE-10, the ClamAV failure drill done locally: the scanner stops while the worker runs, also in the
 * middle of a scan, and comes back. While it is down the worker is not ready and no file is ever called
 * clean; once it is back the next scan works without a restart (kyp/backend/performance.md section 7). The
 * daemon is reached through a fault proxy (`startFaultProxy`), so the shared ClamAV is never stopped.
 */
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

import { startFaultProxy, type FaultProxy } from '@zappyo/test-fixtures';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createStatusServer, type StatusServer } from '../../src/common/status-server.js';
import {
  createClamavClient,
  ScannerUnavailableError,
  type ClamavClient,
} from '../../src/security-scanning/clamav-client.js';

let proxy: FaultProxy;
let clamav: ClamavClient;
let status: StatusServer;
let statusUrl: string;

beforeAll(async () => {
  proxy = await startFaultProxy(inject('clamav'));
  clamav = createClamavClient({ host: '127.0.0.1', port: proxy.port, timeoutMs: 5_000 });
  status = createStatusServer([{ name: 'clamav', check: () => clamav.ping() }]);
  const port = await status.listen(0, '127.0.0.1');
  statusUrl = `http://127.0.0.1:${String(port)}/health/ready`;
});

afterAll(async () => {
  await status.close();
  await proxy.close();
});

/** A stream that sends `chunks` pieces of 256 KB, one every 20 ms, so a scan takes a while. */
function slowStream(chunks: number): Readable {
  let sent = 0;
  return new Readable({
    read() {
      if (sent === chunks) {
        this.push(null);
        return;
      }
      sent += 1;
      setTimeout(() => this.push(randomBytes(256 * 1024)), 20);
    },
  });
}

describe('ClamAV stops and comes back', () => {
  it('makes the worker not ready and never calls a file clean while it is down', async () => {
    expect((await fetch(statusUrl)).status).toBe(200);

    await proxy.stop();
    const ready = await fetch(statusUrl);
    expect(ready.status).toBe(503);
    expect(await ready.json()).toMatchObject({ dependencies: { clamav: 'down' } });
    await expect(clamav.scanStream(Readable.from([randomBytes(1_000)]))).rejects.toBeInstanceOf(
      ScannerUnavailableError,
    );

    await proxy.start();
    expect((await fetch(statusUrl)).status).toBe(200);
    expect(await clamav.scanStream(Readable.from([randomBytes(1_000)]))).toEqual({
      status: 'CLEAN',
    });
  });

  it('gives "unavailable", not "clean", when it stops in the middle of a scan', async () => {
    const scan = clamav.scanStream(slowStream(40));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await proxy.stop();

    await expect(scan).rejects.toBeInstanceOf(ScannerUnavailableError);
    await proxy.start();
  });
});
