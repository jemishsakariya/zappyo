import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { PlayableGame } from '@zappyo/game-adapters';

import { RECENTLY_PLAYED_STORAGE_KEY } from '@/features/recently-played';

import { GamePagePlayer } from './game-page-player';
import type { PlayerFrameProps } from './player-frame';

// The real frame starts a game; this one only offers the ready event the player would send.
vi.mock('./lazy-player-frame', () => ({
  LazyPlayerFrame: ({ onReady }: PlayerFrameProps) => (
    <button type="button" onClick={onReady}>
      Game is ready
    </button>
  ),
}));

afterEach(() => {
  window.localStorage.clear();
});

const HOSTING = {
  gameDomain: 'games.test',
  protocol: 'http',
  siteOrigin: 'http://site.test',
} as const;

const GAME: PlayableGame = {
  title: 'Car Race',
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

const StoredSchema = z.array(z.object({ slug: z.string() }));

function storedSlugs(): string[] {
  const text = window.localStorage.getItem(RECENTLY_PLAYED_STORAGE_KEY);
  return text === null ? [] : StoredSchema.parse(JSON.parse(text)).map((play) => play.slug);
}

describe('GamePagePlayer', () => {
  it('adds the game to recently played when it is ready, not when the page opens', async () => {
    render(<GamePagePlayer slug="car-race" game={GAME} hosting={HOSTING} />);
    expect(storedSlugs()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Game is ready' }));
    expect(storedSlugs()).toEqual(['car-race']);
  });
});
