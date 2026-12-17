import { describe, expect, it, vi } from 'vitest';

import { getConfig } from '@/lib/config';

import BotCheckGalleryPage from './bot-check/page';
import GameSurfacesGalleryPage from './games/page';
import GalleryPage from './page';
import SectionsGalleryPage from './sections/page';

vi.mock('@/lib/config', () => ({ getConfig: vi.fn() }));

describe('GalleryPage', () => {
  it('answers 404 when the gallery is turned off', () => {
    vi.mocked(getConfig).mockReturnValue({
      environment: 'production',
      webOrigin: 'https://zappyo.games',
      apiInternalUrl: 'http://api:4000',
      revalidateSecret: 'x'.repeat(32),
      apiWebsiteSecret: null,
      allowIndexing: true,
      galleryEnabled: false,
      trustedDomainsMaxAgeMs: 300_000,
      mediaOrigin: 'https://media.zappyo.games',
      gameDomain: 'play.zappyo.games',
      gameDomainProtocol: 'https',
      gameFrameSource: 'https://*.play.zappyo.games',
      storageUploadOrigin: 'https://upload.zappyo.games',
      botCheckSiteKey: '1x00000000000000000000AA',
      analyticsCountsAutomatedBrowsers: false,
      monitoring: { dsn: null, environment: 'production', release: null },
    });
    expect(() => GalleryPage()).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(() => GameSurfacesGalleryPage()).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(() => SectionsGalleryPage()).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(() => BotCheckGalleryPage()).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  });
});
