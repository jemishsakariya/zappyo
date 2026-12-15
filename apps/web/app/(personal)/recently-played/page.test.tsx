import { describe, expect, it, vi } from 'vitest';

import { getConfig } from '@/lib/config';

import { generateMetadata } from './page';

vi.mock('@/lib/config', () => ({ getConfig: vi.fn(() => ({ allowIndexing: true })) }));

describe('the recently-played page metadata', () => {
  it('reads the configuration per request, not when the module loads (next build has no environment)', () => {
    expect(getConfig).not.toHaveBeenCalled();
    expect(generateMetadata()).toEqual({
      title: 'Recently Played',
      robots: { index: false, follow: true },
    });
    expect(getConfig).toHaveBeenCalledOnce();
  });
});
