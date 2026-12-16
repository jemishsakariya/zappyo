// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { redirectOrNotFound, stepForMissingPath } from './redirects';

const resolveRedirect = vi.hoisted(() => vi.fn());
const navigation = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('not-found');
  }),
  permanentRedirect: vi.fn((path: string) => {
    throw new Error(`308 ${path}`);
  }),
  redirect: vi.fn((path: string) => {
    throw new Error(`307 ${path}`);
  }),
}));

vi.mock('@/services/redirects.service', () => ({ resolveRedirect }));
vi.mock('next/navigation', () => navigation);

beforeEach(() => {
  resolveRedirect.mockReset();
});

describe('what a missing path does', () => {
  it('goes where a permanent redirect points', async () => {
    resolveRedirect.mockResolvedValue({ toPath: '/games/new', statusCode: 301 });
    expect(await stepForMissingPath('/games/old')).toEqual({
      kind: 'redirect',
      toPath: '/games/new',
      permanent: true,
    });
  });

  it('keeps a temporary redirect temporary', async () => {
    resolveRedirect.mockResolvedValue({ toPath: '/summer', statusCode: 302 });
    expect(await stepForMissingPath('/category/sale')).toEqual({
      kind: 'redirect',
      toPath: '/summer',
      permanent: false,
    });
  });

  it('sends an upper-case path straight to the redirect target, in one hop', async () => {
    resolveRedirect.mockResolvedValue({ toPath: '/games/new', statusCode: 301 });
    expect(await stepForMissingPath('/games/OLD')).toMatchObject({ toPath: '/games/new' });
  });

  it('sends an upper-case path without a redirect to its lower-case form', async () => {
    resolveRedirect.mockResolvedValue(null);
    expect(await stepForMissingPath('/games/Turbo-Kart')).toEqual({
      kind: 'redirect',
      toPath: '/games/turbo-kart',
      permanent: true,
    });
  });

  it('is a 404 when nothing matches', async () => {
    resolveRedirect.mockResolvedValue(null);
    expect(await stepForMissingPath('/games/unknown')).toEqual({ kind: 'not-found' });
  });

  it('never redirects a path to itself', async () => {
    resolveRedirect.mockResolvedValue({ toPath: '/games/same', statusCode: 301 });
    expect(await stepForMissingPath('/games/same')).toEqual({ kind: 'not-found' });
  });
});

describe('redirectOrNotFound', () => {
  it('answers 308 for a permanent redirect', async () => {
    resolveRedirect.mockResolvedValue({ toPath: '/games/new', statusCode: 301 });
    await expect(redirectOrNotFound('/games/old')).rejects.toThrow('308 /games/new');
  });

  it('answers 307 for a temporary redirect', async () => {
    resolveRedirect.mockResolvedValue({ toPath: '/games/new', statusCode: 302 });
    await expect(redirectOrNotFound('/games/old')).rejects.toThrow('307 /games/new');
  });

  it('answers 404 when there is nowhere to go', async () => {
    resolveRedirect.mockResolvedValue(null);
    await expect(redirectOrNotFound('/games/unknown')).rejects.toThrow('not-found');
  });
});
