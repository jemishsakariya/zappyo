import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { PlayableGame } from '@zappyo/game-adapters';

import { RECENTLY_PLAYED_STORAGE_KEY } from '@/features/recently-played';
import type { SessionState } from '@/features/account';
import { loadProgress, saveProgress } from '@/services/player-library.service';

import { GamePagePlayer } from './game-page-player';
import type { PlayerFrameProps } from './player-frame';

const frames = vi.hoisted(() => {
  const latest: { last: PlayerFrameProps | null } = { last: null };
  return latest;
});

// The real frame starts a game; this one only offers the ready event the player would send.
vi.mock('./player-frame', () => ({
  PlayerFrame: (props: PlayerFrameProps) => {
    frames.last = props;
    return (
      <button
        type="button"
        onClick={() => props.onReady?.({ type: 'ready', loadMs: 120, signal: 'sdk-ready' })}
      >
        Game is ready
      </button>
    );
  },
}));
// The analytics the page's player feeds, recorded instead of sent.
const analytics = vi.hoisted(() => {
  const recorded: { events: Array<[string, unknown]> } = { events: [] };
  return recorded;
});
vi.mock('@/features/analytics/lib/analytics', () => ({
  trackEvent: (name: string, properties: unknown) => {
    analytics.events.push([name, properties]);
  },
  flushAnalytics: () => undefined,
  startAnalytics: () => undefined,
}));
const session = vi.hoisted(() => {
  const known: { current: SessionState } = { current: { status: 'visitor' } };
  return known;
});
vi.mock('@/features/account', () => ({ useKnownSession: () => session.current }));
vi.mock('@/services/player-library.service', () => ({
  loadProgress: vi.fn(() => Promise.resolve({ data: { level: 7 }, savedAt: null })),
  saveProgress: vi.fn(() => Promise.resolve({ data: null, savedAt: null })),
}));

const PLAYER = {
  id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  email: 'ada@example.test',
  displayName: 'Ada',
  isEmailVerified: true,
  preferences: { theme: 'dark' as const },
};

afterEach(() => {
  window.localStorage.clear();
  session.current = { status: 'visitor' };
  frames.last = null;
  analytics.events = [];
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
    render(<GamePagePlayer slug="car-race" gameId={null} game={GAME} hosting={HOSTING} />);
    expect(storedSlugs()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Game is ready' }));
    expect(storedSlugs()).toEqual(['car-race']);
  });

  it('sends the game’s player events when the page knows its id, and none without it (P7-FE-03)', async () => {
    const gameId = '0190f0f0-0000-7000-8000-0000000000aa';
    const { unmount } = render(
      <GamePagePlayer slug="car-race" gameId={gameId} game={GAME} hosting={HOSTING} />,
    );
    frames.last?.events?.onPlayClick?.();
    await userEvent.click(screen.getByRole('button', { name: 'Game is ready' }));
    expect(analytics.events.map(([name]) => name)).toEqual([
      'game_player_load',
      'game_play_click',
      'game_load_success',
    ]);
    expect(analytics.events[2]).toEqual([
      'game_load_success',
      { gameId, buildId: GAME.buildId, loadMs: 120, signal: 'SDK_READY' },
    ]);
    unmount();

    analytics.events = [];
    render(<GamePagePlayer slug="car-race" gameId={null} game={GAME} hosting={HOSTING} />);
    frames.last?.events?.onPlayClick?.();
    await userEvent.click(screen.getByRole('button', { name: 'Game is ready' }));
    expect(analytics.events).toEqual([]);
  });

  it('gives a visitor no saved progress: the player refuses saves', () => {
    render(<GamePagePlayer slug="car-race" gameId={null} game={GAME} hosting={HOSTING} />);
    expect(frames.last?.onProgressSave).toBeUndefined();
    expect(frames.last?.onProgressLoad).toBeUndefined();
  });

  it('keeps a confirmed player’s progress in the account', async () => {
    session.current = { status: 'player', player: PLAYER };
    render(<GamePagePlayer slug="car-race" gameId={null} game={GAME} hosting={HOSTING} />);
    expect(await frames.last?.onProgressSave?.({ level: 8 })).toBe(true);
    expect(saveProgress).toHaveBeenCalledWith('car-race', { level: 8 });
    expect(await frames.last?.onProgressLoad?.()).toEqual({ level: 7 });
    expect(loadProgress).toHaveBeenCalledWith('car-race');
  });

  it('gives a player without a confirmed email no saved progress', () => {
    session.current = { status: 'player', player: { ...PLAYER, isEmailVerified: false } };
    render(<GamePagePlayer slug="car-race" gameId={null} game={GAME} hosting={HOSTING} />);
    expect(frames.last?.onProgressSave).toBeUndefined();
  });
});
