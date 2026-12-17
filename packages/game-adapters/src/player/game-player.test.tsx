// @vitest-environment jsdom
import { createMessage, parseMessage } from '@zappyo/game-sdk';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { StrictMode, type JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PRODUCTION, SAMPLE_GAME } from '../adapters/adapter.test-helpers.js';
import { SDK_HELLO_GRACE_MS } from '../adapters/hosted-html5.adapter.js';
import type { AdBreakAnswer, AdBreakHost } from '../ads/ad-break-host.js';
import type { BrowserEnvironment } from '../checks/environment.js';
import { buildFrameSpec } from '../frame/frame-builder.js';
import type { PlayableGame } from '../types.js';
import { GamePlayer, type GamePlayerProps } from './game-player.js';
import { GamePlayerStage, parseAspectRatio } from './game-player-stage.js';
import type { PlayerEvent } from './player-machine.js';
import { DESKTOP, manualClock, PHONE } from './player.test-helpers.js';
import { useGamePlayer } from './use-game-player.js';

// The hosted adapter waits a moment after the frame's `load` for a late SDK hello (FE-0022). The tests
// run that wait at once on fake timers, only around the load: the player's own clock is the test's
// `manualClock`, and userEvent needs real timers.
/** The frame loads, and the game sent no hello: the wait passes. */
function loadWithoutSdk(frame: HTMLIFrameElement): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    fireEvent.load(frame);
    act(() => {
      vi.advanceTimersByTime(SDK_HELLO_GRACE_MS);
    });
  } finally {
    vi.useRealTimers();
  }
}

afterEach(() => {
  cleanup();
});

const TIMEOUT_MS = SAMPLE_GAME.loadingTimeoutSeconds * 1000;

/** The stage with the website's action bar buttons, as the game page will draw them. */
function Page({ onReport, ...options }: GamePlayerProps): JSX.Element {
  const player = useGamePlayer(options);
  return (
    <>
      <GamePlayerStage player={player} onReport={onReport} />
      <button type="button" onClick={player.restart} disabled={!player.canRestart}>
        Restart
      </button>
      {player.canFullscreen ? (
        <button type="button" onClick={player.fullscreen.toggle}>
          Fullscreen
        </button>
      ) : null}
    </>
  );
}

function setUp(props: Partial<GamePlayerProps> = {}) {
  const time = manualClock();
  let environment: BrowserEnvironment = DESKTOP;
  const events: PlayerEvent[] = [];
  const view = render(
    <Page
      game={SAMPLE_GAME}
      hosting={PRODUCTION}
      clock={time.clock}
      detectEnvironment={() => environment}
      onEvent={(event) => events.push(event)}
      {...props}
    />,
  );
  return {
    ...view,
    time,
    events,
    user: userEvent.setup(),
    setEnvironment: (next: BrowserEnvironment) => {
      environment = next;
    },
    frames: () => view.container.querySelectorAll('iframe'),
    advance: (milliseconds: number) => {
      act(() => {
        time.advance(milliseconds);
      });
    },
  };
}

const GAME_ORIGIN = 'https://g7k2m9xq4.play.zappyo.games';

/** A message from the game's frame, as the browser delivers it to the page. */
function postFromGame(frame: HTMLIFrameElement, data: unknown): void {
  window.dispatchEvent(
    new MessageEvent('message', { data, origin: GAME_ORIGIN, source: frame.contentWindow }),
  );
}

/** Says hello from the game and returns the session id of the host's `host_init`. */
function handshakeThrough(frame: HTMLIFrameElement): string {
  const gameWindow = frame.contentWindow;
  if (gameWindow === null) {
    throw new Error('The frame has no window.');
  }
  const post = vi.spyOn(gameWindow, 'postMessage').mockImplementation(() => undefined);
  act(() => {
    postFromGame(frame, createMessage('sdk_hello', { sdkVersion: '1.0.0' }));
  });
  const parsed = parseMessage(post.mock.calls.at(-1)?.[0], 'host-to-game');
  if (!parsed.ok || parsed.message.sessionId === undefined) {
    throw new Error('The host did not answer the hello.');
  }
  return parsed.message.sessionId;
}

function onlyFrame(frames: NodeListOf<HTMLIFrameElement>): HTMLIFrameElement {
  expect(frames).toHaveLength(1);
  const [frame] = frames;
  if (frame === undefined) {
    throw new Error('No frame.');
  }
  return frame;
}

describe('GamePlayer', () => {
  describe('idle', () => {
    it('shows the artwork, icon, title, Play button and device line, and no iframe', () => {
      const { container, frames } = setUp();
      expect(screen.getByText('Car Racing')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Play Car Racing' })).toBeTruthy();
      expect(screen.getByText('Desktop, tablet and phone')).toBeTruthy();
      const images = [...container.querySelectorAll('img')].map((image) =>
        image.getAttribute('src'),
      );
      expect(images).toEqual([SAMPLE_GAME.artworkUrl, SAMPLE_GAME.iconUrl]);
      expect(frames()).toHaveLength(0);
    });

    it('draws the first letter when the game has no images', () => {
      const { container } = setUp({ game: { ...SAMPLE_GAME, iconUrl: null, artworkUrl: null } });
      expect(container.querySelectorAll('img')).toHaveLength(0);
      expect(screen.getByText('C')).toBeTruthy();
    });

    it('shows the adapter warnings under the device line', () => {
      const unity: PlayableGame = { ...SAMPLE_GAME, engine: 'UNITY_WEBGL', minMemoryMb: 150 };
      setUp({ game: unity, detectEnvironment: () => PHONE });
      expect(screen.getByText('This game is large and may not run well on a phone')).toBeTruthy();
    });

    it('keeps the game shape', () => {
      const { container } = setUp({ game: { ...SAMPLE_GAME, aspectRatio: '9:16' } });
      const box = container.querySelector<HTMLElement>('[tabindex="-1"]');
      expect(box?.style.aspectRatio).toBe('9 / 16');
    });
  });

  describe('Play', () => {
    it('creates one iframe with the built attributes, behind the loading screen', async () => {
      const { user, frames } = setUp();
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));

      const frame = onlyFrame(frames());
      const spec = buildFrameSpec(SAMPLE_GAME, PRODUCTION);
      expect(frame.getAttribute('src')).toBe(spec.src);
      expect(frame.getAttribute('title')).toBe(spec.title);
      expect(frame.getAttribute('sandbox')).toBe(spec.sandbox);
      expect(frame.getAttribute('allow')).toBe(spec.allow);
      expect(frame.getAttribute('referrerpolicy')).toBe(spec.referrerPolicy);
      expect(frame.hasAttribute('loading')).toBe(false);
      expect(frame.hasAttribute('allowfullscreen')).toBe(false);

      expect(screen.getByText('Loading Car Racing…')).toBeTruthy();
      const bar = screen.getByRole('progressbar', { name: 'Loading Car Racing' });
      expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    });

    it('shows the progress the game reports', async () => {
      const { user, frames } = setUp();
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const frame = onlyFrame(frames());
      const sessionId = handshakeThrough(frame);
      act(() => {
        postFromGame(frame, createMessage('loading_progress', { percent: 41.6 }, { sessionId }));
      });
      expect(screen.getByText('Loading Car Racing… 42%')).toBeTruthy();
      const bar = screen.getByRole('progressbar', { name: 'Loading Car Racing' });
      expect(bar.getAttribute('aria-valuenow')).toBe('42');
      expect(bar.querySelector<HTMLElement>('div')?.style.width).toBe('41.6%');
    });

    it('shows the game once its frame has loaded, and moves focus into it', async () => {
      const { user, frames, events } = setUp();
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const frame = onlyFrame(frames());
      loadWithoutSdk(frame);
      expect(screen.queryByRole('status')).toBeNull();
      expect(document.activeElement).toBe(frame);
      expect(events.map((event) => event.type)).toEqual(['play-click', 'load-start', 'ready']);
    });

    it('calls the event props the website listens to', async () => {
      const calls: string[] = [];
      const { user, frames, advance } = setUp({
        onPlayClick: () => calls.push('play-click'),
        onLoadStart: (event) => calls.push(`load-start ${event.cause}`),
        onReady: (event) => calls.push(`ready ${event.signal}`),
        onTimeout: (event) => calls.push(`timeout ${event.seconds}`),
        onSessionEnd: (event) => calls.push(`session-end ${event.cause}`),
      });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      loadWithoutSdk(onlyFrame(frames()));
      await user.click(screen.getByRole('button', { name: 'Restart' }));
      advance(TIMEOUT_MS);
      expect(calls).toEqual([
        'play-click',
        'load-start play',
        'ready frame-load',
        'session-end restart',
        'load-start restart',
        'timeout 60',
      ]);
    });
  });

  describe('the pre-game ad', () => {
    it('shows the advert screen without a frame, then loads the game when the ad ends', async () => {
      let endAd: (answer: AdBreakAnswer) => void = () => undefined;
      const adBreaks: AdBreakHost = {
        decide: () => ({ allowed: true, provider: 'test' }),
        run: () =>
          new Promise<AdBreakAnswer>((resolve) => {
            endAd = resolve;
          }),
      };
      const { user, frames, events } = setUp({ adBreaks });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));

      const advert = screen.getByRole('status');
      expect(advert.textContent).toContain('Advertisement');
      expect(advert.textContent).toContain('Your game starts after this short ad.');
      expect(frames()).toHaveLength(0);

      await act(async () => {
        endAd({ status: 'shown', rewarded: false });
        await Promise.resolve();
      });
      expect(onlyFrame(frames())).toBeTruthy();
      expect(events.map((event) => event.type)).toEqual([
        'play-click',
        'pre-game-ad',
        'load-start',
      ]);
    });

    it('draws the host’s overlay inside the game’s box, over the advert screen', () => {
      function WithOverlay(): JSX.Element {
        const player = useGamePlayer({
          game: SAMPLE_GAME,
          hosting: PRODUCTION,
          detectEnvironment: () => DESKTOP,
        });
        return (
          <GamePlayerStage
            player={player}
            overlay={<div role="region" aria-label="Advertisement" />}
          />
        );
      }
      render(<WithOverlay />);
      const overlay = screen.getByRole('region', { name: 'Advertisement' });
      const box = overlay.parentElement;
      expect(box?.getAttribute('tabindex')).toBe('-1');
      // After the state screen, so it is drawn on top of it.
      expect(box?.lastElementChild).toBe(overlay);
    });

    it('gives the focus to the overlay’s marked element when the advert screen opens', async () => {
      const adBreaks: AdBreakHost = {
        decide: () => ({ allowed: true, provider: 'test' }),
        run: () => new Promise<AdBreakAnswer>(() => undefined),
      };
      function WithAdvertOverlay(): JSX.Element {
        const player = useGamePlayer({
          game: SAMPLE_GAME,
          hosting: PRODUCTION,
          detectEnvironment: () => DESKTOP,
          adBreaks,
        });
        return (
          <GamePlayerStage
            player={player}
            overlay={
              player.view.snapshot.state === 'advert' ? (
                <div
                  role="region"
                  aria-label="Advertisement"
                  tabIndex={-1}
                  data-player-overlay-focus=""
                />
              ) : null
            }
          />
        );
      }
      render(<WithAdvertOverlay />);
      await userEvent.setup().click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const overlay = await screen.findByRole('region', { name: 'Advertisement' });
      expect(document.activeElement).toBe(overlay);
    });
  });

  describe('timeout and error', () => {
    it('removes the frame on timeout, and Retry creates a new one', async () => {
      const { user, frames, advance } = setUp();
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const first = onlyFrame(frames());
      advance(TIMEOUT_MS);

      expect(frames()).toHaveLength(0);
      expect(screen.getByRole('alert').textContent).toContain(
        'This game is taking too long to load.',
      );
      const retry = screen.getByRole('button', { name: 'Retry' });
      expect(document.activeElement).toBe(retry);

      await user.click(retry);
      const second = onlyFrame(frames());
      expect(second).not.toBe(first);
    });

    it('offers only reporting once no retry is left, suggesting “not loading”', async () => {
      const onReport = vi.fn();
      const { user, advance } = setUp({ maxRetries: 0, onReport });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      advance(TIMEOUT_MS);
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Report a problem' }));
      expect(onReport).toHaveBeenCalledExactlyOnceWith('NOT_LOADING');
    });

    it('offers Retry and reporting together on a timeout while retries are left', async () => {
      const onReport = vi.fn();
      const { user, advance } = setUp({ onReport });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      advance(TIMEOUT_MS);
      const alert = screen.getByRole('alert');
      expect([...alert.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
        'Retry',
        'Report a problem',
      ]);
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retry' }));
    });

    it('shows no report button on a timeout or an error when the page passes no `onReport`', async () => {
      const { user, frames, advance } = setUp({ maxRetries: 0 });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      advance(TIMEOUT_MS);
      expect(screen.getByRole('alert').textContent).toContain('taking too long');
      expect(screen.queryByRole('button', { name: 'Report a problem' })).toBeNull();
      expect(screen.getByRole('alert').querySelectorAll('button')).toHaveLength(0);
      expect(frames()).toHaveLength(0);
    });

    it('shows the error screen when the game stops with a fatal error', async () => {
      const errors: string[] = [];
      const { user, frames } = setUp({
        onError: (event) => errors.push(`${event.reason} ${event.during}`),
      });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const frame = onlyFrame(frames());
      const sessionId = handshakeThrough(frame);
      act(() => {
        postFromGame(frame, createMessage('fatal_error', { message: 'crash' }, { sessionId }));
      });
      expect(frames()).toHaveLength(0);
      expect(screen.getByRole('alert').textContent).toContain('The game could not be loaded.');
      expect(screen.getByRole('alert').textContent).toContain('Try again in a moment.');
      expect(errors).toEqual(['game-error loading']);
      expect(screen.queryByRole('button', { name: 'Report a problem' })).toBeNull();
    });

    it('offers reporting on the error screen, suggesting “not loading”', async () => {
      const onReport = vi.fn();
      const { user, frames } = setUp({ onReport });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const frame = onlyFrame(frames());
      const sessionId = handshakeThrough(frame);
      act(() => {
        postFromGame(frame, createMessage('fatal_error', { message: 'crash' }, { sessionId }));
      });
      await user.click(screen.getByRole('button', { name: 'Report a problem' }));
      expect(onReport).toHaveBeenCalledExactlyOnceWith('NOT_LOADING');
    });
  });

  describe('Restart', () => {
    it('replaces the frame while the game plays', async () => {
      const { user, frames } = setUp();
      const restart = screen.getByRole<HTMLButtonElement>('button', { name: 'Restart' });
      expect(restart.disabled).toBe(true);
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const first = onlyFrame(frames());
      loadWithoutSdk(first);
      expect(restart.disabled).toBe(false);

      await user.click(restart);
      const second = onlyFrame(frames());
      expect(second).not.toBe(first);
      expect(first.isConnected).toBe(false);
    });
  });

  describe('checks', () => {
    it('explains why the game cannot run here, without a frame', async () => {
      const { user, frames } = setUp({
        game: { ...SAMPLE_GAME, requiresKeyboard: true },
        detectEnvironment: () => ({ ...PHONE, orientation: 'LANDSCAPE' }),
      });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      expect(screen.getByRole('alert').textContent).toContain(
        'This game needs a keyboard, so it is desktop only.',
      );
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      expect(frames()).toHaveLength(0);
    });

    it('offers Try again when offline, which starts again from idle', async () => {
      const { user, setEnvironment } = setUp();
      setEnvironment({ ...DESKTOP, isOnline: false });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      expect(screen.getByRole('alert').textContent).toContain('Check your connection');
      const tryAgain = screen.getByRole('button', { name: 'Try again' });
      expect(document.activeElement).toBe(tryAgain);

      setEnvironment(DESKTOP);
      await user.click(tryAgain);
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Play Car Racing' }));
    });

    it('asks to turn a phone upright for a portrait game', async () => {
      const portrait: PlayableGame = { ...SAMPLE_GAME, orientation: 'PORTRAIT' };
      const { user } = setUp({
        game: portrait,
        detectEnvironment: () => ({ ...PHONE, orientation: 'LANDSCAPE' }),
      });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      expect(screen.getByRole('status').textContent).toContain('This game plays in portrait.');
    });

    it('asks to rotate, and loads once the device is turned', async () => {
      const landscape: PlayableGame = { ...SAMPLE_GAME, orientation: 'LANDSCAPE' };
      const { user, setEnvironment, frames } = setUp({ game: landscape });
      setEnvironment(PHONE);
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      expect(screen.getByRole('status').textContent).toContain('Rotate your device');
      expect(screen.getByRole('status').textContent).toContain('This game plays in landscape.');

      setEnvironment({ ...PHONE, orientation: 'LANDSCAPE' });
      act(() => {
        window.dispatchEvent(new Event('orientationchange'));
      });
      expect(frames()).toHaveLength(1);
    });
  });

  describe('a game that cannot be loaded', () => {
    it('has no adapter: the error screen, without Play', () => {
      const onProblem = vi.fn();
      setUp({ adapters: [], onProblem });
      expect(screen.queryByRole('button', { name: 'Play Car Racing' })).toBeNull();
      expect(onProblem).toHaveBeenCalledWith('no-adapter');
    });

    it('offers reporting for a game set up wrongly when the page passes `onReport`', async () => {
      const onReport = vi.fn();
      const { user } = setUp({ adapters: [], onReport });
      await user.click(screen.getByRole('button', { name: 'Report a problem' }));
      expect(onReport).toHaveBeenCalledExactlyOnceWith('NOT_LOADING');
    });

    it('shows the error screen without Play and reports the problem code', () => {
      const onProblem = vi.fn();
      setUp({ hosting: { ...PRODUCTION, gameDomain: undefined }, onProblem });
      expect(screen.queryByRole('button', { name: 'Play Car Racing' })).toBeNull();
      expect(screen.getByRole('alert').textContent).toContain('This game is not set up correctly.');
      expect(screen.queryByRole('button', { name: 'Fullscreen' })).toBeNull();
      expect(onProblem).toHaveBeenCalledWith('missing-game-domain');
    });
  });

  describe('the page', () => {
    it('removes the frame and ends the session when the player leaves the page', async () => {
      const sessions: string[] = [];
      const { user, frames, unmount, container } = setUp({
        onSessionEnd: (event) => sessions.push(event.cause),
      });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      loadWithoutSdk(onlyFrame(frames()));
      unmount();
      expect(container.querySelectorAll('iframe')).toHaveLength(0);
      expect(document.querySelectorAll('iframe')).toHaveLength(0);
      expect(sessions).toEqual(['leave']);
    });

    it('pauses the game while the page is hidden and resumes it when shown', async () => {
      const { user, frames } = setUp();
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const frame = onlyFrame(frames());
      const gameWindow = frame.contentWindow;
      if (gameWindow === null) {
        throw new Error('The frame has no window.');
      }
      const post = vi.spyOn(gameWindow, 'postMessage').mockImplementation(() => undefined);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(post).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'host_pause', payload: { reason: 'visibility' } }),
        GAME_ORIGIN,
      );
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(post).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'host_resume', payload: { reason: 'visibility' } }),
        GAME_ORIGIN,
      );
    });
  });

  it('is the whole player in one element, reading the real browser by default', async () => {
    // jsdom has neither media queries nor WebGL: a desktop with a mouse and no WebGL.
    vi.stubGlobal('matchMedia', (query: string) =>
      Object.assign(new EventTarget(), { matches: query === '(any-pointer: fine)', media: query }),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const user = userEvent.setup();
    render(<GamePlayer game={SAMPLE_GAME} hosting={PRODUCTION} className="rounded-2xl" />);
    await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('works under StrictMode, without taking focus on mount', async () => {
    const user = userEvent.setup();
    render(
      <StrictMode>
        <GamePlayer game={SAMPLE_GAME} hosting={PRODUCTION} detectEnvironment={() => DESKTOP} />
      </StrictMode>,
    );
    expect(document.activeElement).toBe(document.body);
    await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
    const frame = onlyFrame(document.querySelectorAll('iframe'));
    loadWithoutSdk(frame);
    expect(document.activeElement).toBe(frame);
  });

  it('passes the game messages and the dropped ones on, for the debug log', async () => {
    const messages: string[] = [];
    const dropped: string[] = [];
    const { user, frames } = setUp({
      onMessage: (message) => messages.push(message.type),
      onDrop: (reason) => dropped.push(reason),
    });
    await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
    const frame = onlyFrame(frames());
    handshakeThrough(frame);
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: createMessage('sdk_hello', { sdkVersion: '1.0.0' }),
          origin: 'https://evil.example',
          source: frame.contentWindow,
        }),
      );
    });
    expect(messages).toEqual(['sdk_hello']);
    expect(dropped).toEqual(['wrong-origin']);
  });

  describe('the admin preview', () => {
    const previewOf = (token: string): string =>
      `https://preview-g7k2m9xq4.play.zappyo.games/${token}/${SAMPLE_GAME.buildId}/index.html`;

    it('loads the preview address, and a new one from the next frame on', async () => {
      const first = previewOf('first-token-abcdefgh');
      const second = previewOf('second-token-abcdefgh');
      const { user, frames, rerender } = setUp({ previewSource: first });
      await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
      const playing = onlyFrame(frames());
      expect(playing.getAttribute('src')).toBe(first);
      loadWithoutSdk(playing);

      rerender(
        <Page
          game={SAMPLE_GAME}
          hosting={PRODUCTION}
          previewSource={second}
          detectEnvironment={() => DESKTOP}
        />,
      );
      expect(onlyFrame(frames())).toBe(playing);
      expect(playing.getAttribute('src')).toBe(first);

      await user.click(screen.getByRole('button', { name: 'Restart' }));
      expect(onlyFrame(frames()).getAttribute('src')).toBe(second);
    });
  });

  it('leaves focus alone when the visitor is elsewhere on the page', async () => {
    const { user, frames } = setUp();
    await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
    const restart = screen.getByRole('button', { name: 'Restart' });
    restart.removeAttribute('disabled');
    restart.focus();
    loadWithoutSdk(onlyFrame(frames()));
    expect(document.activeElement).toBe(restart);
  });
});

describe('parseAspectRatio', () => {
  it('reads width:height and falls back to 16:9', () => {
    expect(parseAspectRatio('4:3')).toEqual({ width: 4, height: 3 });
    expect(parseAspectRatio('16/9')).toEqual({ width: 16, height: 9 });
    expect(parseAspectRatio('0:9')).toEqual({ width: 16, height: 9 });
  });
});
