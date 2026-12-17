// @vitest-environment jsdom
import { createMessage } from '@zappyo/game-sdk';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { PRODUCTION, SAMPLE_GAME } from '../adapters/adapter.test-helpers.js';
import { GamePlayer } from './game-player.js';
import {
  describeDroppedMessage,
  describeGameMessage,
  describePlayerEvent,
  usePlayerDebugLog,
} from './player-debug-log.js';
import { PlayerDebugLogList } from './player-debug-log-list.js';
import type { PlayerSnapshot } from './player-machine.js';
import { DESKTOP, manualClock } from './player.test-helpers.js';

afterEach(() => {
  cleanup();
});

const SNAPSHOT: PlayerSnapshot = { state: 'playing', loadCount: 1, retriesLeft: 3, reason: null };
const PREVIEW_ORIGIN = 'https://preview-g7k2m9xq4.play.zappyo.games';
const PREVIEW = `${PREVIEW_ORIGIN}/first-token-abcdefgh/${SAMPLE_GAME.buildId}/index.html`;

/** No timer runs out in these tests. */
const CLOCK = manualClock().clock;

/** The admin preview as P2-AD-19 will build it: the player and its log side by side. */
function Preview({ now }: { now: () => number }): JSX.Element {
  const log = usePlayerDebugLog({ now });
  return (
    <>
      <GamePlayer
        game={SAMPLE_GAME}
        hosting={{ ...PRODUCTION, siteOrigin: 'https://admin.zappyo.games' }}
        previewSource={PREVIEW}
        clock={CLOCK}
        detectEnvironment={() => DESKTOP}
        {...log.events}
      />
      <PlayerDebugLogList entries={log.entries} />
    </>
  );
}

function lines(): string[] {
  const list = screen.getByRole('list', { name: 'Player events' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');
}

describe('the debug log in the preview', () => {
  it('lists the state changes, the game messages and the dropped messages', async () => {
    let time = 1000;
    render(<Preview now={() => time} />);
    expect(screen.getByText('Nothing logged yet.')).toBeTruthy();

    time = 1250;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play Car Racing' }));
    const frame = document.querySelector('iframe');
    if (frame === null) {
      throw new Error('No frame.');
    }
    time = 2500;
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: createMessage('sdk_hello', { sdkVersion: '1.0.0' }),
          origin: 'https://g7k2m9xq4.play.zappyo.games',
          source: frame.contentWindow,
        }),
      );
    });
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: createMessage('sdk_hello', { sdkVersion: '1.0.0' }),
          origin: PREVIEW_ORIGIN,
          source: frame.contentWindow,
        }),
      );
    });
    fireEvent.load(frame);

    expect(lines()).toEqual([
      '0.25 sPlayerPlay pressed → checking',
      '0.25 sPlayerFrame 1 loading (play) → loading',
      '1.50 sDroppedwrong-origin (sdk_hello)',
      '1.50 sGamesdk_hello {"sdkVersion":"1.0.0"}',
    ]);
    const dropped = screen.getByText('wrong-origin (sdk_hello)').closest('li');
    expect(dropped?.dataset['source']).toBe('dropped');
  });

  it('logs a preview that cannot be loaded', () => {
    function Broken(): JSX.Element {
      const log = usePlayerDebugLog({ now: () => 0 });
      return (
        <>
          <GamePlayer
            game={SAMPLE_GAME}
            hosting={PRODUCTION}
            previewSource="https://example.com/"
            detectEnvironment={() => DESKTOP}
            {...log.events}
          />
          <PlayerDebugLogList entries={log.entries} />
        </>
      );
    }
    render(<Broken />);
    expect(lines()).toEqual(['0.00 sPlayerCannot load the game (invalid-preview-source)']);
  });
});

describe('usePlayerDebugLog', () => {
  it('keeps only the newest entries and can be cleared', () => {
    const { result } = renderHook(() => usePlayerDebugLog({ limit: 2, now: () => 0 }));
    act(() => {
      result.current.events.onDrop('rate-limited', null);
      result.current.events.onDrop('wrong-session', null);
      result.current.events.onDrop('wrong-source', null);
    });
    expect(result.current.entries.map((entry) => entry.text)).toEqual([
      'wrong-session',
      'wrong-source',
    ]);
    expect(new Set(result.current.entries.map((entry) => entry.id)).size).toBe(2);
    act(() => {
      result.current.clear();
    });
    expect(result.current.entries).toEqual([]);
  });

  it('keeps the same callbacks between renders', () => {
    const now = (): number => 0;
    const { result, rerender } = renderHook(() => usePlayerDebugLog({ now }));
    const first = result.current.events;
    rerender();
    expect(result.current.events).toBe(first);
  });
});

describe('the log lines', () => {
  it('describes every player event with the state after it', () => {
    expect(
      describePlayerEvent({ type: 'ready', loadMs: 1234, signal: 'sdk-ready' }, SNAPSHOT),
    ).toBe('Ready after 1.2 s → playing');
    expect(
      describePlayerEvent(
        { type: 'unsupported', reason: 'no-webgl' },
        { ...SNAPSHOT, state: 'unsupported' },
      ),
    ).toBe('Cannot run here (no-webgl) → unsupported');
    expect(describePlayerEvent({ type: 'rotate-needed' }, { ...SNAPSHOT, state: 'rotate' })).toBe(
      'Waiting for the device to be turned → rotate',
    );
    expect(describePlayerEvent({ type: 'rotated' }, SNAPSHOT)).toBe('Device turned → playing');
    expect(describePlayerEvent({ type: 'pre-game-ad' }, { ...SNAPSHOT, state: 'advert' })).toBe(
      'Pre-game ad → advert',
    );
    expect(describePlayerEvent({ type: 'timeout', seconds: 60 }, SNAPSHOT)).toBe(
      'Not ready after 60 s → playing',
    );
    expect(
      describePlayerEvent({ type: 'error', reason: 'game-error', during: 'playing' }, SNAPSHOT),
    ).toBe('Error while playing (game-error) → playing');
    expect(
      describePlayerEvent({ type: 'session-end', durationMs: 65_000, cause: 'restart' }, SNAPSHOT),
    ).toBe('Session ended after 65.0 s (restart) → playing');
  });

  it('shows a message type alone when it has no payload, and cuts a long payload', () => {
    expect(describeGameMessage(createMessage('game_ready', {}))).toBe('game_ready');
    const long = describeGameMessage(createMessage('fatal_error', { message: 'x'.repeat(300) }));
    expect(long.startsWith('fatal_error {"message":"xxx')).toBe(true);
    expect(long.endsWith('…')).toBe(true);
    expect(long.length).toBe('fatal_error '.length + 121);
  });

  it('names the type of a dropped message only when it has one', () => {
    expect(describeDroppedMessage('bad-envelope', 'hello')).toBe('bad-envelope');
    expect(describeDroppedMessage('bad-envelope', { type: 42 })).toBe('bad-envelope');
    expect(describeDroppedMessage('rate-limited', { type: 'loading_progress' })).toBe(
      'rate-limited (loading_progress)',
    );
  });
});
