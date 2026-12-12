import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  SDK_HELLO_GRACE_MS,
  type FrameHosting,
  type HostedPlayableGame,
} from '@zappyo/game-adapters';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { attributeOf, textOf } from '@/test/dom-text';

import { GamePreviewFrame } from './game-preview-frame';

const GAME: HostedPlayableGame = {
  title: 'Car Racing',
  iconUrl: null,
  artworkUrl: null,
  gameKey: 'k3x9qz',
  engine: 'HTML5',
  aspectRatio: '16:9',
  orientation: 'ANY',
  supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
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
  buildId: '01900000-0000-7000-8000-0000000000d1',
  entryPoint: 'index.html',
  runtimeParameters: {},
};

const HOSTING: FrameHosting = {
  gameDomain: 'play.zappyo.games',
  protocol: 'https',
  siteOrigin: 'https://admin.zappyo.games',
};

const PREVIEW_ORIGIN = 'https://preview-k3x9qz.play.zappyo.games';
const previewOf = (token: string): string =>
  `${PREVIEW_ORIGIN}/${token}/${GAME.buildId}/index.html`;
const FIRST = previewOf('first-token-abcdefgh');

/** A message from the game, as the SDK would send it. */
function hello(): unknown {
  return {
    channel: 'zappyo',
    version: 1,
    direction: 'game-to-host',
    type: 'sdk_hello',
    payload: { sdkVersion: '1.0.0' },
  };
}

function onlyFrame(): HTMLIFrameElement {
  const frames = document.querySelectorAll('iframe');
  expect(frames).toHaveLength(1);
  const [frame] = frames;
  if (frame === undefined) {
    throw new Error('No frame.');
  }
  return frame;
}

function post(frame: HTMLIFrameElement, origin: string, data: unknown): void {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { data, origin, source: frame.contentWindow }),
    );
  });
}

function logLines(): string[] {
  const list = screen.queryByRole('list', { name: 'Player events' });
  return list === null
    ? []
    : within(list)
        .getAllByRole('listitem')
        .map((item) => textOf(item));
}

beforeEach(() => {
  // jsdom has neither media queries nor WebGL: a desktop with a mouse, which an HTML5 game needs no more of.
  vi.stubGlobal('matchMedia', (query: string) =>
    Object.assign(new EventTarget(), { matches: query === '(any-pointer: fine)', media: query }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function play(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
  return user;
}

/**
 * The frame loads, and the game sent no hello: the player's short wait for a late hello passes (fake
 * timers only around the load, since userEvent needs real ones).
 */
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

describe('the preview player', () => {
  it("loads the API's preview address in the shared player's sandboxed frame", async () => {
    render(<GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={FIRST} />);
    expect(screen.getByText('Nothing logged yet.')).toBeTruthy();
    await play();
    const frame = onlyFrame();
    expect(attributeOf(frame, 'src')).toBe(FIRST);
    expect(attributeOf(frame, 'sandbox')).not.toContain('allow-top-navigation');
    loadWithoutSdk(frame);
    expect(logLines().some((line) => line.includes('Ready after'))).toBe(true);
  });

  it('ignores messages from any origin but the preview host, and logs them as dropped', async () => {
    render(<GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={FIRST} />);
    await play();
    const frame = onlyFrame();
    const gameWindow = frame.contentWindow;
    if (gameWindow === null) {
      throw new Error('The frame has no window.');
    }
    const answers = vi.spyOn(gameWindow, 'postMessage').mockImplementation(() => undefined);

    for (const origin of [
      'https://evil.example',
      'https://admin.zappyo.games',
      'https://k3x9qz.play.zappyo.games',
      'https://preview-other.play.zappyo.games',
    ]) {
      post(frame, origin, hello());
    }
    expect(answers).not.toHaveBeenCalled();
    const dropped = logLines().filter((line) => line.includes('Dropped'));
    expect(dropped).toHaveLength(4);
    expect(dropped.every((line) => line.includes('wrong-origin (sdk_hello)'))).toBe(true);

    post(frame, PREVIEW_ORIGIN, hello());
    expect(answers).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'host_init' }),
      PREVIEW_ORIGIN,
    );
    expect(logLines().at(-1)).toContain('Gamesdk_hello');
  });

  it('refuses an address that is not this build on its preview host, with no frame', () => {
    const elsewhere = `https://k3x9qz.play.zappyo.games/first-token-abcdefgh/${GAME.buildId}/index.html`;
    render(<GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={elsewhere} />);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(logLines().at(-1)).toContain('Cannot load the game (invalid-preview-source)');
  });

  it('uses a renewed address from the next frame on, without reloading the running game', async () => {
    const { rerender } = render(
      <GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={FIRST} />,
    );
    const user = await play();
    const playing = onlyFrame();
    loadWithoutSdk(playing);
    const second = previewOf('second-token-abcdefgh');
    rerender(<GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={second} />);
    expect(onlyFrame()).toBe(playing);
    expect(attributeOf(playing, 'src')).toBe(FIRST);

    // Reload starts a fresh player, which loads the renewed address; the log is kept.
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
    expect(attributeOf(onlyFrame(), 'src')).toBe(second);
    expect(logLines().filter((line) => line.includes('Play pressed'))).toHaveLength(2);
  });

  it('shows the game at a desktop, tablet or phone width', async () => {
    render(<GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={FIRST} />);
    const user = userEvent.setup();
    const box = (): HTMLElement | null => document.querySelector('[data-device]');
    expect(attributeOf(box(), 'data-device')).toBe('desktop');
    expect(screen.getByRole('radio', { name: 'Desktop' })).toHaveProperty('checked', true);

    await user.click(screen.getByRole('radio', { name: 'Phone' }));
    expect(attributeOf(box(), 'data-device')).toBe('phone');
    expect(box()?.className).toContain('max-w-[390px]');
    await user.click(screen.getByRole('radio', { name: 'Tablet' }));
    expect(box()?.className).toContain('max-w-[820px]');
    expect(screen.getByRole('group', { name: 'Device width' })).toBeTruthy();
  });

  it('offers Fullscreen only to a game that allows it, and clears the log', async () => {
    const { unmount } = render(
      <GamePreviewFrame game={GAME} hosting={HOSTING} previewSource={FIRST} />,
    );
    expect(screen.getByRole('button', { name: 'Fullscreen' })).toBeTruthy();
    const user = await play();
    expect(logLines()).not.toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('Nothing logged yet.')).toBeTruthy();
    unmount();

    render(
      <GamePreviewFrame
        game={{ ...GAME, isFullscreenAllowed: false }}
        hosting={HOSTING}
        previewSource={FIRST}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Fullscreen' })).toBeNull();
  });
});
