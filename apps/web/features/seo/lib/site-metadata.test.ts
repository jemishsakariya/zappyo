import { describe, expect, it, vi } from 'vitest';

import { buildSiteMetadata, siteSeoOf } from './site-metadata';
import { buildWebManifest } from './web-manifest';

vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: true }) }));

const INPUT = {
  siteName: 'Zappyo',
  origin: 'https://zappyo.test',
  googleSiteVerification: '',
  bingSiteVerification: '',
  faviconUrl: null,
};

describe('buildSiteMetadata', () => {
  it('sets the base address, the title template, the manifest and the built-in icons', () => {
    const metadata = buildSiteMetadata(INPUT);
    expect(String(metadata.metadataBase)).toBe('https://zappyo.test/');
    expect(metadata.title).toEqual({ default: 'Zappyo', template: '%s | Zappyo' });
    expect(metadata.manifest).toBe('/manifest.webmanifest');
    expect(metadata.verification).toEqual({});
    expect(metadata.icons).toEqual({
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { url: '/icon.png', type: 'image/png', sizes: '32x32' },
        { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
        { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
      ],
      apple: [{ url: '/apple-icon.png', sizes: '180x180' }],
    });
  });

  it('adds the verification codes that are set', () => {
    expect(
      buildSiteMetadata({
        ...INPUT,
        googleSiteVerification: 'g-code',
        bingSiteVerification: 'b-code',
      }).verification,
    ).toEqual({ google: 'g-code', other: { 'msvalidate.01': 'b-code' } });
    expect(buildSiteMetadata({ ...INPUT, googleSiteVerification: 'g-code' }).verification).toEqual({
      google: 'g-code',
    });
  });

  it('uses a favicon uploaded in the settings instead of the built-in icons', () => {
    expect(
      buildSiteMetadata({ ...INPUT, faviconUrl: 'https://assets.zappyo.test/media/fav.png' }).icons,
    ).toEqual({
      icon: [{ url: 'https://assets.zappyo.test/media/fav.png' }],
      apple: [{ url: 'https://assets.zappyo.test/media/fav.png' }],
    });
  });
});

describe('siteSeoOf', () => {
  it('shares the settings’ default image, else the team-made one', () => {
    expect(
      siteSeoOf({ siteName: 'Zappyo', origin: 'https://zappyo.test', defaultSocialImageUrl: null })
        .defaultSocialImage,
    ).toEqual({ url: '/social-default.png', width: 1200, height: 630 });
    expect(
      siteSeoOf({
        siteName: 'Zappyo',
        origin: 'https://zappyo.test',
        defaultSocialImageUrl: 'https://assets.zappyo.test/media/share.png',
      }).defaultSocialImage,
    ).toEqual({ url: 'https://assets.zappyo.test/media/share.png' });
  });
});

describe('buildWebManifest', () => {
  it('names the site and lists the 192 and 512 icons', () => {
    expect(buildWebManifest('Zappyo', 'Free games')).toEqual({
      name: 'Zappyo',
      short_name: 'Zappyo',
      description: 'Free games',
      start_url: '/',
      display: 'browser',
      background_color: '#6214B7',
      theme_color: '#6214B7',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  });
});
