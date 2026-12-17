import { describe, expect, it } from 'vitest';

import {
  AdminBrandingSettingsSchema,
  SaveAdminBrandingSettingsBodySchema,
} from './branding.schemas.js';

const LOGO_ID = '0190b5a4-0000-7000-8000-000000000001';

const logo = {
  id: LOGO_ID,
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://media.example.test/media/2026/12/logo.webp',
  width: 512,
  height: 128,
  altText: 'Zappyo',
};

describe('admin branding settings (media ids, decision 0026)', () => {
  it('answers ids with the chosen images, never storage keys', () => {
    const parsed = AdminBrandingSettingsSchema.parse({
      values: { logoMediaId: LOGO_ID, iconMediaId: null, faviconMediaId: null },
      logo,
      icon: null,
      favicon: null,
      updatedAt: null,
    });
    expect(parsed.values.logoMediaId).toBe(LOGO_ID);
    expect(JSON.stringify(parsed)).not.toContain('Key');
  });

  it('saves ids only: a storage key or an unknown field is refused', () => {
    expect(
      SaveAdminBrandingSettingsBodySchema.safeParse({
        values: { logoMediaId: LOGO_ID, iconMediaId: null, faviconMediaId: null },
        updatedAt: '2026-12-17T10:00:00.000Z',
      }).success,
    ).toBe(true);
    expect(
      SaveAdminBrandingSettingsBodySchema.safeParse({
        values: { logoMediaId: 'media/2026/12/logo.webp', iconMediaId: null, faviconMediaId: null },
        updatedAt: null,
      }).success,
    ).toBe(false);
    expect(
      SaveAdminBrandingSettingsBodySchema.safeParse({
        values: {
          logoMediaId: null,
          iconMediaId: null,
          faviconMediaId: null,
          logoKey: 'media/2026/12/logo.webp',
        },
        updatedAt: null,
      }).success,
    ).toBe(false);
  });
});
