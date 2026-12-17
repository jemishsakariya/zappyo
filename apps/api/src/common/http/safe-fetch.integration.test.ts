/**
 * `safeFetch` over real connections to a local HTTPS site (its certificate is made at test time): the
 * failures an admin can meet once the address passed the rules, each with the message they read.
 */
import { createServer } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startLocalHttpsSite, type LocalHttpsSite } from '#test/helpers/local-https-site.js';

import { safeFetch, type SafeFetchOptions } from './safe-fetch.js';

let site: LocalHttpsSite;
let nextAnswer: { status: number; location?: string } | 'never' = { status: 200 };

beforeAll(async () => {
  site = await startLocalHttpsSite((_request, response) => {
    if (nextAnswer === 'never') {
      // A site that takes the request and never answers (P8-BE-07).
      return;
    }
    const headers = nextAnswer.location === undefined ? {} : { location: nextAnswer.location };
    response.writeHead(nextAnswer.status, headers);
    response.end();
  });
});

afterAll(async () => {
  await site.close();
});

function options(overrides: Partial<SafeFetchOptions> = {}): SafeFetchOptions {
  return { ...site.fetchOptions, isAllowedHost: () => true, ...overrides };
}

/** A local port that nothing listens on. */
async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe('safeFetch over a connection', () => {
  it('answers with the page when everything is right (the test site works)', async () => {
    nextAnswer = { status: 200 };
    expect(await safeFetch(site.url('/game'), options())).toMatchObject({ ok: true, status: 200 });
  });

  it('refuses a certificate it does not trust', async () => {
    nextAnswer = { status: 200 };
    const { ca: _trusted, ...untrusting } = options();
    const result = await safeFetch(site.url('/game'), untrusting);
    expect(result).toEqual({
      ok: false,
      failure: 'UNREACHABLE',
      message: 'A secure connection to games.test could not be made.',
    });
  });

  it('says the site could not be reached when nothing answers on its port', async () => {
    const result = await safeFetch(site.url('/game'), options({ connectPort: await closedPort() }));
    expect(result).toEqual({
      ok: false,
      failure: 'UNREACHABLE',
      message: 'games.test could not be reached.',
    });
  });

  it('gives up at its timeout on a site that takes the request and never answers', async () => {
    nextAnswer = 'never';
    const startedAt = Date.now();
    const result = await safeFetch(site.url('/game'), options({ timeoutMs: 500 }));
    expect(Date.now() - startedAt).toBeLessThan(3_000);
    expect(result).toEqual({
      ok: false,
      failure: 'UNREACHABLE',
      message: 'games.test did not answer within 1 seconds.',
    });
  });

  it('refuses a redirect to an address that is not valid', async () => {
    nextAnswer = { status: 302, location: 'https://[not-an-address/' };
    const result = await safeFetch(site.url('/game'), options());
    expect(result).toEqual({
      ok: false,
      failure: 'BAD_STATUS',
      message: 'The page redirects to an address that is not valid.',
    });
  });
});
