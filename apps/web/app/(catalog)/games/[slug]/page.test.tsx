import { describe, expect, it, vi } from 'vitest';

import { getGame } from '@/services/games.service';
import { publicGame } from '@/test/fixtures/public-game';

import { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/services/games.service', () => ({ getGame: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({ allowIndexing: true, webOrigin: 'https://zappyo.test' }),
}));

const params = Promise.resolve({ slug: 'car-racing' });

describe('the game page metadata', () => {
  it('names the game, is indexed and gives its canonical address on the canonical origin', async () => {
    vi.mocked(getGame).mockResolvedValue(publicGame());
    expect(await generateMetadata({ params })).toMatchObject({
      title: { absolute: 'Car Racing | Zappyo' },
      description: 'Race cars.',
      robots: { index: true, follow: true },
      alternates: { canonical: 'https://zappyo.test/games/car-racing' },
    });
  });

  it('uses the game’s SEO values from the API, with its sharing image', async () => {
    vi.mocked(getGame).mockResolvedValue({
      ...publicGame(),
      seo: {
        title: 'Car Racing: Drift Free | Zappyo',
        description: 'The admin’s text.',
        canonicalPath: '/games/car-racing',
        isIndexable: false,
        ogTitle: 'Drift now',
        ogDescription: 'Share text',
        ogImageUrl: 'https://assets.zappyo.test/media/car.png',
        disabledStructuredData: [],
      },
    });
    const metadata = await generateMetadata({ params });
    expect(metadata).toMatchObject({
      title: { absolute: 'Car Racing: Drift Free | Zappyo' },
      description: 'The admin’s text.',
      robots: { index: false, follow: true },
      openGraph: {
        title: 'Drift now',
        images: [{ url: 'https://assets.zappyo.test/media/car.png' }],
      },
    });
  });

  it('adds nothing for a game the public may not see (the page answers 404)', async () => {
    vi.mocked(getGame).mockResolvedValue(null);
    expect(await generateMetadata({ params })).toEqual({});
  });
});
