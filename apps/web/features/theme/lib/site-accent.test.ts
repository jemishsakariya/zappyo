import { ACCENTS, PublicSettingsSchema, type PublicSettings } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';

import { getPublicSettings } from '@/services/settings.service';

import { accentAttributeOf, loadSiteAccent } from './site-accent';

vi.mock('@/services/settings.service', () => ({ getPublicSettings: vi.fn() }));

/** The public settings as the API answers them, with this accent. */
function settingsWith(accent: string): PublicSettings {
  return PublicSettingsSchema.parse({
    siteName: 'Zappyo',
    tagline: 'Play.',
    defaultTheme: 'dark',
    accent,
    branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
    maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
  });
}

describe('accentAttributeOf', () => {
  it('sets nothing for purple, the default the tokens already hold', () => {
    expect(accentAttributeOf('purple')).toBeUndefined();
  });

  it.each(['coral', 'blue', 'violet', 'green'] as const)('sets %s by its name', (accent) => {
    expect(accentAttributeOf(accent)).toBe(accent);
  });

  it('covers every accent the settings allow', () => {
    expect(ACCENTS.map(accentAttributeOf)).toEqual([undefined, 'coral', 'blue', 'violet', 'green']);
  });
});

describe('loadSiteAccent', () => {
  it('takes the accent from the public settings', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(settingsWith('green'));
    expect(await loadSiteAccent()).toBe('green');
  });

  it('falls back to purple when the API cannot answer', async () => {
    vi.mocked(getPublicSettings).mockRejectedValue(new Error('down'));
    expect(await loadSiteAccent()).toBe('purple');
  });
});
