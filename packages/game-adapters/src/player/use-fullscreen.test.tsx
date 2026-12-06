// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PRODUCTION, SAMPLE_GAME } from '../adapters/adapter.test-helpers.js';
import type { BrowserEnvironment } from '../checks/environment.js';
import type { PlayableGame } from '../types.js';
import { GamePlayerStage } from './game-player-stage.js';
import { DESKTOP, PHONE } from './player.test-helpers.js';
import { useGamePlayer } from './use-game-player.js';

/** Properties the fakes added to jsdom's objects, removed after each test. */
const added: Array<{ target: object; key: string }> = [];

function define(target: object, key: string, descriptor: PropertyDescriptor): void {
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  added.push({ target, key });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const { target, key } of added.splice(0)) {
    Reflect.deleteProperty(target, key);
  }
});

function Page({
  game,
  environment,
}: {
  game: PlayableGame;
  environment: BrowserEnvironment;
}): JSX.Element {
  const player = useGamePlayer({ game, hosting: PRODUCTION, detectEnvironment: () => environment });
  return (
    <>
      <GamePlayerStage player={player} />
      <button type="button" onClick={player.fullscreen.toggle}>
        Fullscreen
      </button>
      <output>{player.fullscreen.mode}</output>
    </>
  );
}

function setUp(game: PlayableGame = SAMPLE_GAME, environment: BrowserEnvironment = DESKTOP) {
  const view = render(<Page game={game} environment={environment} />);
  const stage = view.container.firstElementChild;
  if (!(stage instanceof HTMLElement)) {
    throw new Error('No stage.');
  }
  return {
    ...view,
    stage,
    user: userEvent.setup(),
    output: () => view.container.querySelector('output')?.textContent,
  };
}

/** The browser's Fullscreen API, which jsdom does not have. */
function fakeFullscreenApi(options: { refuse?: boolean } = {}) {
  let isFullscreen = false;
  const request = vi.fn(() => {
    if (options.refuse === true) {
      return Promise.reject(new TypeError('Permissions check failed'));
    }
    isFullscreen = true;
    return Promise.resolve();
  });
  define(document, 'fullscreenEnabled', { get: () => true });
  // The element `requestFullscreen` was called on.
  define(document, 'fullscreenElement', {
    get: () => (isFullscreen ? (request.mock.contexts.at(-1) ?? null) : null),
  });
  define(HTMLElement.prototype, 'requestFullscreen', { value: request });
  const exit = vi.fn(() => {
    isFullscreen = false;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  });
  define(document, 'exitFullscreen', { value: exit });
  return {
    request,
    exit,
    /** The visitor leaves with the browser's own control (Esc). */
    leaveByBrowser: () => {
      isFullscreen = false;
      document.dispatchEvent(new Event('fullscreenchange'));
    },
  };
}

/** `screen.orientation`, with a lock that is refused, and the landscape media query. */
function fakeOrientation(isLandscape: boolean, options: { isLockAllowed?: boolean } = {}) {
  const lock = vi.fn(() =>
    options.isLockAllowed === true
      ? Promise.resolve()
      : Promise.reject(new DOMException('Not supported', 'NotSupportedError')),
  );
  const unlock = vi.fn();
  define(window.screen, 'orientation', {
    value: Object.assign(new EventTarget(), { lock, unlock }),
  });
  const query = Object.assign(new EventTarget(), {
    matches: isLandscape,
    media: '(orientation: landscape)',
  });
  vi.stubGlobal('matchMedia', () => query);
  return { lock, unlock };
}

describe('useFullscreen', () => {
  it('fills the screen where the Fullscreen API is missing, and Esc or the control leaves', async () => {
    const { user, stage, output } = setUp();
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(output()).toBe('fill');
    expect(stage.className).toContain('fixed');

    await user.keyboard('{Escape}');
    expect(output()).toBe('off');
    expect(stage.className).not.toContain('fixed');

    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    await user.click(screen.getByRole('button', { name: 'Exit fullscreen' }));
    expect(output()).toBe('off');
  });

  it('puts the stage in the browser fullscreen, with an exit control on top', async () => {
    const api = fakeFullscreenApi();
    const { user, stage, output } = setUp();
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(api.request).toHaveBeenCalledOnce();
    expect(api.request.mock.contexts[0]).toBe(stage);
    expect(output()).toBe('native');
    expect(stage.className).not.toContain('fixed');

    await user.click(screen.getByRole('button', { name: 'Exit fullscreen' }));
    expect(api.exit).toHaveBeenCalledOnce();
    expect(output()).toBe('off');
  });

  it('follows the browser when the visitor leaves fullscreen with its own control', async () => {
    const api = fakeFullscreenApi();
    const { user, output } = setUp();
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    act(() => {
      api.leaveByBrowser();
    });
    expect(output()).toBe('off');
    expect(screen.queryByRole('button', { name: 'Exit fullscreen' })).toBeNull();
  });

  it('fills the screen when the browser refuses fullscreen', async () => {
    fakeFullscreenApi({ refuse: true });
    const { user, output } = setUp();
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(output()).toBe('fill');
  });

  it('leaves fullscreen when the player leaves the page', async () => {
    const api = fakeFullscreenApi();
    const { user, unmount } = setUp();
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    unmount();
    expect(api.exit).toHaveBeenCalledOnce();
  });

  it('shows the rotate prompt on a phone when the orientation lock is refused', async () => {
    fakeFullscreenApi();
    const orientation = fakeOrientation(false);
    const landscape: PlayableGame = { ...SAMPLE_GAME, orientation: 'LANDSCAPE' };
    const { user } = setUp(landscape, { ...PHONE, orientation: 'LANDSCAPE' });
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(orientation.lock).toHaveBeenCalledWith('landscape');
    expect(screen.getByText('Rotate your device')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Exit fullscreen' }));
    expect(orientation.unlock).toHaveBeenCalled();
    expect(screen.queryByText('Rotate your device')).toBeNull();
  });

  it('shows no rotate prompt when the lock is refused after the visitor has left', async () => {
    fakeFullscreenApi();
    let refuseLock: (reason: unknown) => void = () => undefined;
    const lock = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          refuseLock = reject;
        }),
    );
    define(window.screen, 'orientation', {
      value: Object.assign(new EventTarget(), { lock, unlock: vi.fn() }),
    });
    vi.stubGlobal('matchMedia', () =>
      Object.assign(new EventTarget(), { matches: false, media: '(orientation: landscape)' }),
    );
    const landscape: PlayableGame = { ...SAMPLE_GAME, orientation: 'LANDSCAPE' };
    const { user } = setUp(landscape, PHONE);
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    await user.click(screen.getByRole('button', { name: 'Exit fullscreen' }));
    await act(async () => {
      refuseLock(new DOMException('Not allowed', 'NotAllowedError'));
      await Promise.resolve();
    });
    expect(screen.queryByText('Rotate your device')).toBeNull();
  });

  it('shows no rotate prompt when the browser locks the orientation', async () => {
    fakeFullscreenApi();
    const orientation = fakeOrientation(false, { isLockAllowed: true });
    const portrait: PlayableGame = { ...SAMPLE_GAME, orientation: 'PORTRAIT' };
    const { user } = setUp(portrait, PHONE);
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(orientation.lock).toHaveBeenCalledWith('portrait');
    expect(screen.queryByText('Rotate your device')).toBeNull();
  });

  it('shows no rotate prompt when the phone is already held the right way', async () => {
    fakeFullscreenApi();
    fakeOrientation(true);
    const landscape: PlayableGame = { ...SAMPLE_GAME, orientation: 'LANDSCAPE' };
    const { user } = setUp(landscape, { ...PHONE, orientation: 'LANDSCAPE' });
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(screen.queryByText('Rotate your device')).toBeNull();
  });

  it('locks nothing on a desktop or for a game that plays either way', async () => {
    fakeFullscreenApi();
    const orientation = fakeOrientation(true);
    const { user } = setUp({ ...SAMPLE_GAME, orientation: 'PORTRAIT' }, DESKTOP);
    await user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    cleanup();
    const anyWay = setUp(SAMPLE_GAME, PHONE);
    await anyWay.user.click(screen.getByRole('button', { name: 'Fullscreen' }));
    expect(orientation.lock).not.toHaveBeenCalled();
  });
});
