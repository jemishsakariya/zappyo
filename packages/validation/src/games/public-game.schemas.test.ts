import { describe, expect, it } from 'vitest';

import { GamePlaySchema, PublicGameParamsSchema, PublicGameSchema } from './public-game.schemas.js';

const COMMON = {
  gameKey: 'g7k2m9xq4',
  engine: 'HTML5',
  aspectRatio: '16:9',
  orientation: 'ANY',
  supportedDevices: ['DESKTOP', 'PHONE'],
  isFullscreenAllowed: true,
  requiresKeyboard: false,
  requiresWebGL: false,
  permissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
  capabilities: ['LIFECYCLE'],
  loadingTimeoutSeconds: 60,
  minMemoryMb: null,
};

const HOSTED = {
  ...COMMON,
  integrationMethod: 'ZIP_UPLOAD',
  buildId: '0190f0f0-0000-7000-8000-000000000001',
  entryPoint: 'index.html',
  runtimeParameters: { level: '1' },
};

const EXTERNAL = {
  ...COMMON,
  engine: 'EXTERNAL_IFRAME',
  integrationMethod: 'EXTERNAL_URL',
  externalUrl: 'https://games.example.com/play',
};

describe('the public game contract', () => {
  it('accepts a hosted and an external game', () => {
    const game = {
      slug: 'car-racing',
      title: 'Car Racing',
      shortDescription: 'Race cars.',
      iconUrl: 'https://assets.example.com/icon.webp',
      artworkUrl: null,
      primaryCategory: { slug: 'racing', name: 'Racing' },
      play: HOSTED,
    };
    expect(PublicGameSchema.parse(game)).toEqual(game);
    expect(PublicGameSchema.parse({ ...game, play: EXTERNAL }).play).toEqual(EXTERNAL);
  });

  it('needs the build for a hosted game and the URL for an external one', () => {
    const { buildId: _buildId, ...noBuild } = HOSTED;
    expect(GamePlaySchema.safeParse(noBuild).success).toBe(false);
    const { externalUrl: _externalUrl, ...noUrl } = EXTERNAL;
    expect(GamePlaySchema.safeParse(noUrl).success).toBe(false);
    expect(GamePlaySchema.safeParse({ ...HOSTED, integrationMethod: 'EXTERNAL_URL' }).success).toBe(
      false,
    );
  });

  it('refuses an external address that is not HTTPS and a game key that is not a host name', () => {
    expect(
      GamePlaySchema.safeParse({ ...EXTERNAL, externalUrl: 'http://games.example.com/' }).success,
    ).toBe(false);
    expect(GamePlaySchema.safeParse({ ...HOSTED, gameKey: 'Bad.Key' }).success).toBe(false);
  });

  it('leaves out fields it does not know', () => {
    const parsed = GamePlaySchema.parse({ ...HOSTED, storagePrefix: 'games/x/' });
    expect(parsed).not.toHaveProperty('storagePrefix');
  });

  it('takes a slug as its only parameter', () => {
    expect(PublicGameParamsSchema.safeParse({ slug: 'car-racing' }).success).toBe(true);
    expect(PublicGameParamsSchema.safeParse({ slug: 'Car Racing' }).success).toBe(false);
  });
});
