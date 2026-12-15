// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { cleanSearchText, searchGames, searchSuggestions } from './search.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cleanSearchText', () => {
  it('trims, and gives null when nothing is left', () => {
    expect(cleanSearchText('  car racing ')).toBe('car racing');
    expect(cleanSearchText(['puzzle', 'other'])).toBe('puzzle');
    expect(cleanSearchText('   ')).toBeNull();
    expect(cleanSearchText(undefined)).toBeNull();
  });

  it('replaces control characters and keeps at most 100 characters', () => {
    expect(cleanSearchText('car\u0000racing\n')).toBe('car racing');
    expect(cleanSearchText('a'.repeat(150))).toHaveLength(100);
    expect(cleanSearchText('😀'.repeat(120))).toBe('😀'.repeat(100));
  });
});

describe('searchGames', () => {
  it('asks the API without caching', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        Response.json({ data: [], meta: { page: 2, pageSize: 24, total: 0, totalPages: 0 } }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await searchGames('car racing', 2);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.internal:4000/v1/search?q=car+racing&page=2',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });
});

describe('searchSuggestions', () => {
  it('does not ask the API for fewer than two characters', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await searchSuggestions(' a ')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks for the trimmed text', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);
    expect(await searchSuggestions(' ca ')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.internal:4000/v1/search/suggestions?q=ca',
      expect.anything(),
    );
  });
});
