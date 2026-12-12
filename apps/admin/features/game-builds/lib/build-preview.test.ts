import { DEFAULT_RUNTIME_CONFIG, type RuntimeConfig } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { sampleAdminBuild } from '@/test/build-samples';
import { sampleAdminGame } from '@/test/game-samples';

import {
  isPreviewable,
  MIN_PREVIEW_REFRESH_MS,
  PREVIEW_REFRESH_MARGIN_MS,
  previewRefreshDelay,
  toPreviewGame,
} from './build-preview';

const RUNTIME: RuntimeConfig = {
  ...DEFAULT_RUNTIME_CONFIG,
  aspectRatio: '4:3',
  orientation: 'LANDSCAPE',
  isDesktopOnly: true,
  iframePermissions: ['CAMERA'],
  sandboxFlags: ['allow-forms'],
  sdkCapabilities: ['LIFECYCLE'],
  runtimeParameters: { level: '2' },
  minMemoryMb: 300,
  updatedAt: '2026-12-10T10:00:00.000Z',
};

const DEFAULT_RUNTIME: RuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG, updatedAt: null };

const ASSET = {
  kind: 'IMAGE' as const,
  status: 'READY' as const,
  width: 512,
  height: 512,
  altText: '',
};

const GAME = sampleAdminGame({
  supportedDevices: ['DESKTOP', 'PHONE'],
  media: [
    {
      role: 'THUMBNAIL',
      sortOrder: 0,
      asset: { ...ASSET, id: 'a1', url: 'https://m.test/t.webp' },
    },
    { role: 'ICON', sortOrder: 0, asset: { ...ASSET, id: 'a2', url: 'https://m.test/i.webp' } },
  ],
});

describe('which builds can be previewed', () => {
  it('is a ready build with its files and a start file only', () => {
    expect(isPreviewable(sampleAdminBuild())).toBe(true);
    expect(isPreviewable(sampleAdminBuild({ status: 'PROCESSING' }))).toBe(false);
    expect(isPreviewable(sampleAdminBuild({ status: 'FAILED' }))).toBe(false);
    expect(isPreviewable(sampleAdminBuild({ filesDeletedAt: '2026-12-11T09:00:00.000Z' }))).toBe(
      false,
    );
    expect(isPreviewable(sampleAdminBuild({ entryPoint: null }))).toBe(false);
  });
});

describe('when the preview address is renewed', () => {
  const NOW = Date.parse('2026-12-12T10:00:00.000Z');

  it('is one minute before it ends', () => {
    expect(previewRefreshDelay('2026-12-12T10:15:00.000Z', NOW)).toBe(
      15 * 60_000 - PREVIEW_REFRESH_MARGIN_MS,
    );
    expect(PREVIEW_REFRESH_MARGIN_MS).toBe(60_000);
  });

  it('is never sooner than a few seconds, even for an address that has ended', () => {
    expect(previewRefreshDelay('2026-12-12T10:01:02.000Z', NOW)).toBe(MIN_PREVIEW_REFRESH_MS);
    expect(previewRefreshDelay('2026-12-12T09:00:00.000Z', NOW)).toBe(MIN_PREVIEW_REFRESH_MS);
    expect(previewRefreshDelay('2026-12-12T10:01:06.000Z', NOW)).toBe(6_000);
    expect(MIN_PREVIEW_REFRESH_MS).toBe(5_000);
  });
});

describe("the player's game for a preview", () => {
  it("is the build with the game's own player settings, as the website will play it", () => {
    const build = sampleAdminBuild({ entryPoint: 'play/index.html' });
    expect(toPreviewGame(GAME, RUNTIME, build)).toEqual({
      gameKey: GAME.gameKey,
      engine: 'PHASER',
      aspectRatio: '4:3',
      orientation: 'LANDSCAPE',
      supportedDevices: ['DESKTOP'],
      isFullscreenAllowed: true,
      requiresKeyboard: true,
      requiresWebGL: false,
      permissions: ['CAMERA'],
      sandboxFlags: ['allow-forms'],
      isCrossOriginIsolated: false,
      capabilities: ['LIFECYCLE'],
      loadingTimeoutSeconds: 60,
      minMemoryMb: 300,
      integrationMethod: 'ZIP_UPLOAD',
      buildId: build.id,
      entryPoint: 'play/index.html',
      runtimeParameters: { level: '2' },
      title: 'Car Racing',
      iconUrl: 'https://m.test/i.webp',
      artworkUrl: 'https://m.test/t.webp',
    });
  });

  it("uses the build's engine: chosen by hand first, then detected, else the method's usual kind", () => {
    const chosen = sampleAdminBuild({ gameTypeOverride: 'UNITY_WEBGL' });
    expect(toPreviewGame(GAME, RUNTIME, chosen)).toMatchObject({
      engine: 'UNITY_WEBGL',
      requiresWebGL: true,
    });
    const unknown = sampleAdminBuild({ detectedGameType: null });
    expect(toPreviewGame(GAME, RUNTIME, unknown)?.engine).toBe('HTML5');
    const custom = sampleAdminGame({ integrationMethod: 'CUSTOM' });
    expect(toPreviewGame(custom, RUNTIME, unknown)).toMatchObject({
      engine: 'CUSTOM',
      integrationMethod: 'CUSTOM',
    });
  });

  it('plays on every device while the game has no devices chosen yet', () => {
    const draft = sampleAdminGame({ supportedDevices: [] });
    expect(toPreviewGame(draft, DEFAULT_RUNTIME, sampleAdminBuild())?.supportedDevices).toEqual([
      'DESKTOP',
      'TABLET',
      'PHONE',
    ]);
    const tablets = sampleAdminGame({ supportedDevices: ['TABLET'] });
    expect(toPreviewGame(tablets, DEFAULT_RUNTIME, sampleAdminBuild())?.supportedDevices).toEqual([
      'TABLET',
    ]);
  });

  it('has no images when the game has none', () => {
    const game = toPreviewGame(sampleAdminGame(), RUNTIME, sampleAdminBuild());
    expect(game?.iconUrl).toBeNull();
    expect(game?.artworkUrl).toBeNull();
  });

  it('is nothing for an external game or a build that cannot be played', () => {
    const external = sampleAdminGame({ integrationMethod: 'EXTERNAL_URL' });
    expect(toPreviewGame(external, RUNTIME, sampleAdminBuild())).toBeNull();
    expect(toPreviewGame(GAME, RUNTIME, sampleAdminBuild({ status: 'REJECTED' }))).toBeNull();
    expect(toPreviewGame(GAME, RUNTIME, sampleAdminBuild({ entryPoint: null }))).toBeNull();
  });
});
