// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GamePlayerHandle, PlayableGame } from '@zappyo/game-adapters';

import { PlayerFrame } from './player-frame';

const player = vi.hoisted(() => {
  const receivedOptions: unknown[] = [];
  return { restart: vi.fn(), toggle: vi.fn(), receivedOptions };
});

vi.mock('@zappyo/game-adapters', () => ({
  useGamePlayer: (options: unknown): Partial<GamePlayerHandle> => {
    player.receivedOptions.push(options);
    return {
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
  GamePlayerStage: () => <div data-testid="stage" />,
}));

afterEach(cleanup);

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
});
