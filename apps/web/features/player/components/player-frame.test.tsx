// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GamePlayerHandle, InGameAdRequest, PlayableGame } from '@zappyo/game-adapters';

import { AdServicesProvider } from '@/features/ads';
import { testModeAdsConfig } from '@/test/fixtures/ads-config';

import { PlayerFrame } from './player-frame';

const player = vi.hoisted(() => {
  const receivedOptions: unknown[] = [];
  const hosts: unknown[] = [];
  const state: { adBreak: InGameAdRequest | null } = { adBreak: null };
  return { restart: vi.fn(), toggle: vi.fn(), receivedOptions, hosts, state };
});

/** The handle the mocked player gives: only what `PlayerFrame` reads. */
type MockHandle = Partial<Omit<GamePlayerHandle, 'view'>> & {
  view: Pick<GamePlayerHandle['view'], 'adBreak'>;
};

vi.mock('@zappyo/game-adapters', () => ({
  createAdBreakHost: (options: unknown) => {
    player.hosts.push(options);
    return { decide: vi.fn(), run: vi.fn() };
  },
  useGamePlayer: (options: unknown): MockHandle => {
    player.receivedOptions.push(options);
    return {
      view: { adBreak: player.state.adBreak },
      canRestart: true,
      canFullscreen: true,
      restart: player.restart,
      fullscreen: {
        mode: 'off',
        needsRotation: false,
        enter: vi.fn(),
        exit: vi.fn(),
        toggle: player.toggle,
      },
    };
  },
  GamePlayerStage: ({ overlay }: { overlay?: ReactNode }) => (
    <div data-testid="stage">{overlay}</div>
  ),
}));

afterEach(() => {
  cleanup();
  player.state.adBreak = null;
});

const GAME: PlayableGame = {
  title: 'Car Racing',
  iconUrl: null,
  artworkUrl: null,
  gameKey: 'g7k2m9xq4',
  engine: 'HTML5',
  aspectRatio: '16:9',
  orientation: 'ANY',
  supportedDevices: ['DESKTOP'],
  isFullscreenAllowed: true,
  requiresKeyboard: false,
  requiresWebGL: false,
  permissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
  capabilities: [],
  loadingTimeoutSeconds: 60,
  minMemoryMb: null,
  integrationMethod: 'ZIP_UPLOAD',
  buildId: '0190f0f0-0000-7000-8000-000000000001',
  entryPoint: 'index.html',
  runtimeParameters: {},
};
const HOSTING = {
  gameDomain: 'games.test',
  protocol: 'http',
  siteOrigin: 'http://site.test',
} as const;

describe('PlayerFrame', () => {
  it('drives the stage and the action bar from one player', async () => {
    render(<PlayerFrame game={GAME} hosting={HOSTING} />);

    expect(player.receivedOptions.at(-1)).toEqual({ game: GAME, hosting: HOSTING });
    expect(screen.getByTestId('stage')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Restart the game' }));
    await userEvent.click(screen.getByRole('button', { name: 'Play fullscreen' }));

    expect(player.restart).toHaveBeenCalledOnce();
    expect(player.toggle).toHaveBeenCalledOnce();
  });

  it('passes the ready event on to the player', () => {
    const onReady = vi.fn();
    render(<PlayerFrame game={GAME} hosting={HOSTING} onReady={onReady} />);
    expect(player.receivedOptions.at(-1)).toEqual({ game: GAME, hosting: HOSTING, onReady });
  });

  it('gives the player an ad break host for the game page’s ads, and none without', () => {
    const ads = {
      config: testModeAdsConfig([]),
      game: {
        slug: 'car-racing',
        capabilities: [],
        isAdsEnabled: true,
        ageClassification: 'ALL_AGES' as const,
      },
    };
    render(<PlayerFrame game={GAME} hosting={HOSTING} ads={ads} />);
    expect(player.receivedOptions.at(-1)).toEqual({ game: GAME, hosting: HOSTING });
    cleanup();

    render(
      <AdServicesProvider providers={[]} testMode mediaOrigin="https://media.zappyo.test">
        <PlayerFrame game={GAME} hosting={HOSTING} ads={ads} />
      </AdServicesProvider>,
    );
    expect(player.receivedOptions.at(-1)).toHaveProperty('adBreaks');
    expect(player.hosts.at(-1)).toMatchObject({ config: ads.config, game: ads.game });
  });

  it('draws the labelled ad break overlay on the stage only while a break runs', () => {
    render(<PlayerFrame game={GAME} hosting={HOSTING} />);
    expect(screen.queryByRole('region', { name: 'Advertisement' })).toBeNull();
    cleanup();

    player.state.adBreak = { format: 'INTERSTITIAL', moment: 'pre-game' };
    render(<PlayerFrame game={GAME} hosting={HOSTING} />);
    const overlay = screen.getByRole('region', { name: 'Advertisement' });
    expect(screen.getByTestId('stage').contains(overlay)).toBe(true);
    expect(overlay.contains(screen.getByTestId('ad-break-box'))).toBe(true);
  });
});
