/**
 * The one-file SDK script (`zappyo-sdk.js`): built the way the package build makes it, then run in a bare
 * script context the way a game page loads it.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createMessage, parseMessage } from './messages.js';

/**
 * Size limit of the script, gzipped. Measured at P2-FE-11: 33,684 bytes minified, 10,807 gzipped, most of
 * it `zod/mini`. The limit leaves room for small changes; a larger SDK needs a new decision.
 */
const MAX_GZIPPED_BYTES = 12 * 1024;

const HOST_ORIGIN = 'https://zappyo.com';
const SESSION = 'session_0123456789';

/** What a browser gives every script that the SDK uses; nothing from Node. */
const BROWSER_GLOBALS = { crypto, setTimeout, clearTimeout, TextEncoder };

let folder = '';
let code = '';

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'zappyo-sdk-'));
  const outfile = join(folder, 'zappyo-sdk.js');
  execFileSync(process.execPath, ['scripts/build-sdk-script.mjs', outfile], {
    cwd: join(import.meta.dirname, '..'),
  });
  code = readFileSync(outfile, 'utf8');
}, 30_000);

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** A page with the script loaded, inside a fake host page. */
function loadScript() {
  const listeners = new Set<(event: unknown) => void>();
  const sent: Array<{ data: unknown; targetOrigin: string }> = [];
  const parent = {
    postMessage: (data: unknown, targetOrigin: string): void => {
      sent.push({ data, targetOrigin });
    },
  };
  const window: Record<string, unknown> = {
    parent,
    addEventListener: (_type: string, listener: (event: unknown) => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: unknown) => void) =>
      listeners.delete(listener),
  };
  runInNewContext(code, { window, ...BROWSER_GLOBALS });
  const deliver = (data: unknown): void => {
    listeners.forEach((listener) => {
      listener({ origin: HOST_ORIGIN, source: parent, data });
    });
  };
  return { window, sent, deliver };
}

describe('the SDK script', () => {
  it(`stays under ${String(MAX_GZIPPED_BYTES)} bytes gzipped`, () => {
    const gzipped = gzipSync(code).length;
    expect(gzipped).toBeLessThanOrEqual(MAX_GZIPPED_BYTES);
  });

  it('adds only window.ZappyoGameSDK, once', () => {
    const page = loadScript();
    expect(Object.keys(page.window)).toEqual([
      'parent',
      'addEventListener',
      'removeEventListener',
      'ZappyoGameSDK',
    ]);
    const first = page.window['ZappyoGameSDK'];
    runInNewContext(code, { window: page.window, ...BROWSER_GLOBALS });
    expect(page.window['ZappyoGameSDK']).toBe(first);
  });

  it('lets a game initialise and report progress and ready to the host', async () => {
    const page = loadScript();
    const sdk: unknown = page.window['ZappyoGameSDK'];
    if (typeof sdk !== 'object' || sdk === null) {
      throw new Error('No SDK on the window.');
    }
    const call = (name: string, ...args: unknown[]): unknown => {
      const method: unknown = Reflect.get(sdk, name);
      if (typeof method !== 'function') {
        throw new Error(`No ${name} on the SDK.`);
      }
      return Reflect.apply(method, sdk, args);
    };

    const ready = call('initialize');
    page.deliver(
      createMessage(
        'host_init',
        { capabilities: ['LIFECYCLE'], protocolVersion: 1 },
        { sessionId: SESSION },
      ),
    );
    await expect(ready).resolves.toEqual(['LIFECYCLE']);
    call('loadingProgress', 60);
    call('gameReady');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const messages = page.sent.map(({ data, targetOrigin }) => {
      const parsed = parseMessage(data, 'game-to-host');
      return parsed.ok ? [parsed.message.type, targetOrigin] : parsed.reason;
    });
    expect(messages).toEqual([
      ['sdk_hello', '*'],
      ['loading_progress', HOST_ORIGIN],
      ['game_ready', HOST_ORIGIN],
    ]);
  });
});
