/**
 * P8-BE-03: files that are not public stay out of reach from the internet. A build that is not live is
 * refused by the game-origin check, quarantine (uploads waiting for their scan) has no public address at
 * all, and the upload host takes only signed uploads and signed downloads.
 */
import { describe, expect, it } from 'vitest';

import { readOutsideTarget } from './config/target.js';
import { send } from './support/http.js';

const target = readOutsideTarget();
const { hosts, quarantineBucket, quarantineKey, draftPageUrl } = target;

describe('a build that is not live', () => {
  it.skipIf(draftPageUrl === undefined)('does not serve its page', async () => {
    const url = new URL(draftPageUrl ?? 'https://unset.invalid/');
    const answer = await send(target, url.hostname, `${url.pathname}${url.search}`);

    expect(answer.status).toBe(404);
  });
});

describe('quarantine', () => {
  const key = quarantineKey ?? 'uploads/00000000-0000-4000-8000-000000000000/game.zip';

  it('cannot be read through the upload host', async () => {
    for (const method of ['GET', 'HEAD']) {
      const answer = await send(target, hosts.uploads, `/${quarantineBucket}/${key}`, { method });
      expect(answer.status).toBe(405);
    }
  });

  it('cannot be listed through the upload host', async () => {
    for (const path of [`/${quarantineBucket}/`, `/${quarantineBucket}?list-type=2`, '/']) {
      const answer = await send(target, hosts.uploads, path);
      expect([404, 405]).toContain(answer.status);
      expect(answer.body).not.toContain('<ListBucketResult');
    }
  });

  it('takes no upload without a valid signature', async () => {
    const answer = await send(
      target,
      hosts.uploads,
      `/${quarantineBucket}/uploads/outside-check.txt`,
      {
        method: 'PUT',
        headers: { 'content-type': 'text/plain' },
        body: 'not signed',
      },
    );

    expect(answer.status).toBe(403);
  });

  // A signed upload's address carries `%2F` in its query string (`X-Amz-Credential`). The proxy refuses
  // an encoded "/" in a path, and once refused it in the query string too, which stopped every upload.
  const signedQuery = [
    'X-Amz-Algorithm=AWS4-HMAC-SHA256',
    'X-Amz-Credential=GKOUTSIDECHECK%2F20261217%2Fgarage%2Fs3%2Faws4_request',
    'X-Amz-Date=20261217T000000Z',
    'X-Amz-Expires=900',
    'X-Amz-SignedHeaders=host',
    'X-Amz-Signature=0000000000000000000000000000000000000000000000000000000000000000',
  ].join('&');
  const signedPath = `/${quarantineBucket}/uploads/outside-check.bin?${signedQuery}`;

  it('answers the admin panel’s upload preflight from storage', async () => {
    const adminOrigin = `https://${hosts.admin}`;
    const answer = await send(target, hosts.uploads, signedPath, {
      method: 'OPTIONS',
      headers: {
        origin: adminOrigin,
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type',
      },
    });

    expect(answer.status).toBe(200);
    expect(answer.headers['access-control-allow-origin']).toBe(adminOrigin);
  });

  it('passes a signed upload to storage, which checks its signature', async () => {
    const answer = await send(target, hosts.uploads, signedPath, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: 'not really signed',
    });

    // Garage refuses the made-up signature with its own S3 error (400 or 403 by what it finds wrong
    // first); the proxy's own refusal would be an HTML 404 page.
    expect([400, 403]).toContain(answer.status);
    expect(answer.body).toContain('<Error>');
    expect(answer.body).toContain('<Code>');
  });

  // A reviewer downloads a clean submission file through a five-minute signed link on the upload host
  // (P6-BE), so a signed read reaches storage, which checks the signature; an unsigned one never does.
  it('passes a signed download to storage, which checks its signature', async () => {
    for (const method of ['GET', 'HEAD']) {
      const answer = await send(target, hosts.uploads, signedPath, { method });

      expect([400, 403]).toContain(answer.status);
      if (method === 'GET') {
        expect(answer.body).toContain('<Error>');
      }
    }
  });

  it('cannot be reached through the assets or game hosts', async () => {
    const attempts: ReadonlyArray<readonly [string, string]> = [
      [hosts.assets, `/media/../${key}`],
      [hosts.assets, `/media/%2e%2e/${key}`],
      [hosts.assets, `/media/..%2f${key}`],
      [hosts.assets, `/${key}`],
      [hosts.assets, `/${quarantineBucket}/${key}`],
      [`${target.sampleGameKey}.${hosts.gameDomain}`, `/../../${key}`],
      [
        `${target.sampleGameKey}.${hosts.gameDomain}`,
        `/00000000-0000-4000-8000-000000000000/..%2f..%2f..%2f${key}`,
      ],
    ];
    for (const [host, path] of attempts) {
      const answer = await send(target, host, path);
      expect(answer.status, `${host}${path}`).toBeGreaterThanOrEqual(400);
      expect(answer.status, `${host}${path}`).toBeLessThan(500);
    }
  });

  it.skipIf(quarantineKey === undefined)(
    'keeps a file that is really there unreadable',
    async () => {
      const answer = await send(target, hosts.uploads, `/${quarantineBucket}/${key}`);

      expect(answer.status).toBe(405);
      expect(answer.headers['etag']).toBeUndefined();
    },
  );
});

describe('original media files', () => {
  it('are never served, only the processed copies', async () => {
    const answer = await send(target, hosts.assets, '/media/zcheck/original.jpg');

    expect(answer.status).toBe(404);
  });
});
