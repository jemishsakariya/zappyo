import { describe, expect, it, vi } from 'vitest';

import { getGame } from '@/services/games.service';
import { publicGame } from '@/test/fixtures/public-game';

import { generateMetadata } from './page';

vi.mock('@/services/games.service', () => ({ getGame: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({ allowIndexing: true, webOrigin: 'https://zappyo.test' }),
}));

const params = Promise.resolve({ slug: 'car-racing' });

describe('the game page metadata', () => {
  it('names the game, is indexed and gives its canonical address on the site’s origin', async () => {
    vi.mocked(getGame).mockResolvedValue(publicGame());
    expect(await generateMetadata({ params })).toEqual({
      title: 'Car Racing',
      description: 'Race cars.',
      robots: { index: true, follow: true },
      alternates: { canonical: 'https://zappyo.test/games/car-racing' },
    });
  });

  it('adds nothing for a game the public may not see (the page answers 404)', async () => {
    vi.mocked(getGame).mockResolvedValue(null);
    expect(await generateMetadata({ params })).toEqual({});
  });
});
