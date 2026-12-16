import { describe, expect, it, vi } from 'vitest';

import { getConfig } from '@/lib/config';

import { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/config', () => ({ getConfig: vi.fn(() => ({ allowIndexing: true })) }));

describe('the recently-played page metadata', () => {
  it('reads the configuration per request, not when the module loads (next build has no environment)', async () => {
    expect(getConfig).not.toHaveBeenCalled();
    const metadata = await generateMetadata();
    expect(metadata).toMatchObject({
      title: { absolute: 'Recently Played | Zappyo' },
      robots: { index: false, follow: true },
    });
    expect(getConfig).toHaveBeenCalledOnce();
  });
});
