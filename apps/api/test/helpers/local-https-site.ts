/**
 * A local HTTPS site that stands in for an external game site (P2-BE-22 tests). Its certificate is made at
 * test time with `openssl` in a temporary folder that is removed on close: no key is ever committed.
 *
 * The names `games.test` and `*.games.test` resolve to 127.0.0.1 through `fetchOptions.lookup`, and only
 * 127.0.0.1 counts as allowed, so every other private address keeps being refused.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { SafeFetchOptions } from '../../src/common/http/safe-fetch.js';

export const LOCAL_SITE_DOMAIN = 'games.test';

export type LocalSiteHandler = (request: IncomingMessage, response: ServerResponse) => void;

export interface LocalHttpsSite {
  /** `https://games.test{path}`: the address an admin would type. */
  url(path: string): string;
  /** Pass as `externalFetch` to `buildTestApp`. */
  fetchOptions: Omit<SafeFetchOptions, 'isAllowedHost'>;
  /** The request headers the site received, newest last. */
  received: IncomingHttpHeaders[];
  close(): Promise<void>;
}

/** Other names under `games.test` resolve to these addresses, to test the refusal of private networks. */
const PRIVATE_NAMES: Record<string, string> = {
  'internal.games.test': '10.0.0.1',
  'metadata.games.test': '169.254.169.254',
  'loopback6.games.test': '::1',
};

function makeCertificate(folder: string): { key: string; cert: string } {
  const keyFile = join(folder, 'key.pem');
  const certFile = join(folder, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-days',
      '1',
      '-subj',
      `/CN=${LOCAL_SITE_DOMAIN}`,
      '-addext',
      `subjectAltName=DNS:${LOCAL_SITE_DOMAIN},DNS:*.${LOCAL_SITE_DOMAIN}`,
      '-keyout',
      keyFile,
      '-out',
      certFile,
    ],
    { stdio: 'ignore' },
  );
  return { key: readFileSync(keyFile, 'utf8'), cert: readFileSync(certFile, 'utf8') };
}

export async function startLocalHttpsSite(
  handler: LocalSiteHandler,
  { timeoutMs = 2_000 }: { timeoutMs?: number } = {},
): Promise<LocalHttpsSite> {
  const folder = mkdtempSync(join(tmpdir(), 'zappyo-https-site-'));
  const { key, cert } = makeCertificate(folder);
  const received: IncomingHttpHeaders[] = [];
  const server = createServer({ key, cert }, (request, response) => {
    received.push(request.headers);
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const started = server.address();
  const port = typeof started === 'object' && started !== null ? started.port : 0;

  return {
    url: (path) => `https://${LOCAL_SITE_DOMAIN}${path}`,
    fetchOptions: {
      timeoutMs,
      maxRedirects: 3,
      ca: cert,
      connectPort: port,
      isAddressAllowed: (address) => address === '127.0.0.1',
      lookup: (hostname, callback) => {
        const name = hostname.toLowerCase();
        const privateAddress = PRIVATE_NAMES[name];
        if (privateAddress !== undefined) {
          callback(null, [
            { address: privateAddress, family: privateAddress.includes(':') ? 6 : 4 },
          ]);
          return;
        }
        if (name === LOCAL_SITE_DOMAIN || name.endsWith(`.${LOCAL_SITE_DOMAIN}`)) {
          callback(null, [{ address: '127.0.0.1', family: 4 }]);
          return;
        }
        callback(Object.assign(new Error(`${hostname} not found`), { code: 'ENOTFOUND' }), []);
      },
    },
    received,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
