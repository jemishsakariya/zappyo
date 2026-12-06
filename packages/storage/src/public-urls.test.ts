import { describe, expect, it } from 'vitest';

import { StorageError } from './errors.js';
import { createPublicUrls } from './public-urls.js';

const BUILD = '0190f0f0-0000-7000-8000-000000000002';
const TOKEN = 'eyJwdXJwb3NlIjoiYnVpbGQtcHJldmlldyJ9.c2lnbmF0dXJl-_';
const MEDIA_KEY = 'media/2026/12/0190f0f0-0000-7000-8000-000000000003/w640.webp';

const local = createPublicUrls({
  mediaPublicBaseUrl: 'http://localhost:8080',
  gameDomain: 'games.localhost:8080',
  gameDomainProtocol: 'http',
});
const production = createPublicUrls({
  mediaPublicBaseUrl: 'https://assets.zappyo.games',
  gameDomain: 'play.zappyo.games',
  gameDomainProtocol: 'https',
});

describe('public URLs', () => {
  it('build the same key into a different URL when only the environment changes', () => {
    expect(local.media(MEDIA_KEY)).toBe(`http://localhost:8080/${MEDIA_KEY}`);
    expect(production.media(MEDIA_KEY)).toBe(`https://assets.zappyo.games/${MEDIA_KEY}`);
    expect(production.gameEntry('g7k2m9xq', BUILD, 'index.html')).toBe(
      `https://g7k2m9xq.play.zappyo.games/${BUILD}/index.html`,
    );
    expect(local.gameEntry('g7k2m9xq', BUILD, 'index.html')).toBe(
      `http://g7k2m9xq.games.localhost:8080/${BUILD}/index.html`,
    );
  });

  it('use the preview host for previews, with the token as the first segment of the path', () => {
    expect(production.gamePreview('g7k2m9xq', BUILD, 'Build/index.html', TOKEN)).toBe(
      `https://preview-g7k2m9xq.play.zappyo.games/${TOKEN}/${BUILD}/Build/index.html`,
    );
    expect(local.gamePreview('g7k2m9xq', BUILD, 'My Game/index.html', TOKEN)).toBe(
      `http://preview-g7k2m9xq.games.localhost:8080/${TOKEN}/${BUILD}/My%20Game/index.html`,
    );
  });

  it('refuse a preview token with characters the proxy would not accept', () => {
    for (const token of ['short', `${TOKEN}/x`, `${TOKEN}?x`, `${TOKEN}%2F`, 'a'.repeat(1025)]) {
      expect(() => production.gamePreview('g7k2m9xq', BUILD, 'index.html', token)).toThrow(
        StorageError,
      );
    }
    expect(() => production.gamePreview('g7k2m9xq', '../x', 'index.html', TOKEN)).toThrow(
      StorageError,
    );
  });

  it('encode each part of the path but keep the slashes', () => {
    expect(production.gameEntry('g7k2m9xq', BUILD, 'My Game/play #1.html')).toBe(
      `https://g7k2m9xq.play.zappyo.games/${BUILD}/My%20Game/play%20%231.html`,
    );
  });

  it('refuse keys that are not media, and path tricks', () => {
    expect(() => production.media(`games/g7k2m9xq/builds/${BUILD}/index.html`)).toThrow(
      StorageError,
    );
    expect(() => production.media('media/../manifests/x.json')).toThrow(StorageError);
    expect(() => production.gameEntry('g7k2m9xq', BUILD, '../other/index.html')).toThrow(
      StorageError,
    );
    expect(() => production.gameEntry('evil.com/x', BUILD, 'index.html')).toThrow(StorageError);
  });
});
