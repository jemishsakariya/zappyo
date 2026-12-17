/**
 * P8-BE-03: files that are not public stay out of reach from the internet. A build that is not live is
 * refused by the game-origin check, quarantine (uploads waiting for their scan) has no public address at
 * all, and the upload host takes only signed uploads.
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

  it('cannot be reached through the assets or game hosts', async () => {
    const attempts: ReadonlyArray<readonly [string, string]> = [
      [hosts.assets, `/media/../${key}`],
      [hosts.assets, `/media/%2e%2e/${key}`],
      [hosts.assets, `/media/..%2f${key}`],
      [hosts.assets, `/${key}`],
      [hosts.assets, `/${quarantineBucket}/${key}`],
      [`zcheck01.${hosts.gameDomain}`, `/../../${key}`],
      [
        `zcheck01.${hosts.gameDomain}`,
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
