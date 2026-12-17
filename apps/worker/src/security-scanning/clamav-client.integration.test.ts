/**
 * The ClamAV client against the real daemon from docker-compose.yml (P2-BE-13).
 */
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';

import { eicarTestFile, fixturePath } from '@zappyo/test-fixtures';
import { describe, expect, inject, it } from 'vitest';

import { createClamavClient, ScannerUnavailableError } from './clamav-client.js';

const clamav = createClamavClient(inject('clamav'));

function bytes(...chunks: Buffer[]): Readable {
  return Readable.from(chunks);
}

describe('ClamAV client against the real daemon', () => {
  it('gets PONG', async () => {
    await expect(clamav.ping()).resolves.toBeUndefined();
  });

  it('tells its version and when its signatures were built (P8-BE-05)', async () => {
    const version = await clamav.version();

    expect(version.engine).toMatch(/^\d+\.\d+/);
    expect(version.signaturesVersion).toBeGreaterThan(0);
    expect(version.signaturesBuiltAt?.getTime()).toBeLessThan(Date.now() + 86_400_000);
  });

  it('finds the EICAR test file', async () => {
    const verdict = await clamav.scanStream(bytes(eicarTestFile()));
    expect(verdict).toMatchObject({ status: 'INFECTED' });
    expect(verdict).toHaveProperty('signature', expect.stringMatching(/eicar/i));
  });

  it('finds EICAR inside a ZIP', async () => {
    expect(await clamav.scanFile(fixturePath('evil-eicar.zip'))).toMatchObject({
      status: 'INFECTED',
    });
  });

  it('passes clean files, sent in many chunks', async () => {
    expect(await clamav.scanStream(bytes(randomBytes(300_000), randomBytes(1_000_000)))).toEqual({
      status: 'CLEAN',
    });
    expect(await clamav.scanFile(fixturePath('html5-minimal.zip'))).toEqual({ status: 'CLEAN' });
  });

  it('says "unavailable", never "clean", when the daemon is not there', async () => {
    const stopped = createClamavClient({ host: '127.0.0.1', port: 1, timeoutMs: 2_000 });
    await expect(stopped.scanStream(bytes(eicarTestFile()))).rejects.toBeInstanceOf(
      ScannerUnavailableError,
    );
    await expect(stopped.ping()).rejects.toBeInstanceOf(ScannerUnavailableError);
  });
});
