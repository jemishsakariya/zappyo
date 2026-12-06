/**
 * A bare page around the real player controller (`createPlayerController` from `@zappyo/game-adapters`),
 * for browser tests of games before the game page exists (P2-FE-13). It draws no screens: it creates the
 * iframe from the controller's frame spec in `loading` and `playing`, as `GamePlayerStage` does, and shows
 * the player's state on `<body data-state>`. The test bundles this file with esbuild and calls
 * `window.zappyoHarness.start(game, hosting)`.
 */
import {
  createPlayerController,
  detectEnvironment,
  type FrameHosting,
  type PlayableGame,
  type PlayerView,
} from '@zappyo/game-adapters';

/** What the test reads and does through the page. */
export interface PlayerHarness {
  readonly start: (game: PlayableGame, hosting: FrameHosting) => void;
  readonly play: () => void;
  /** The player's view now, without the functions. */
  readonly view: () => Pick<PlayerView, 'progress' | 'problem'> & { state: string };
  /** The type of every message from the game that passed the host's checks, in order. */
  readonly messages: () => string[];
}

declare global {
  interface Window {
    zappyoHarness?: PlayerHarness;
  }
}

const messages: string[] = [];
let play = (): void => undefined;
let readView = (): PlayerView | null => null;

function start(game: PlayableGame, hosting: FrameHosting): void {
  const controller = createPlayerController({
    game,
    hosting,
    host: () => window,
    detectEnvironment: () => detectEnvironment(window),
  });
  controller.setCallbacks({ onMessage: (message) => messages.push(message.type) });
  let frame: HTMLIFrameElement | null = null;
  let frameKey = '';
  let detach = (): void => undefined;

  const render = (): void => {
    const view = controller.getView();
    const { state } = view.snapshot;
    document.body.dataset['state'] = state;
    const wantsFrame = view.frameSpec !== null && (state === 'loading' || state === 'playing');
    if (frame !== null && (!wantsFrame || frameKey !== view.frameKey)) {
      detach();
      frame.remove();
      frame = null;
    }
    if (wantsFrame && frame === null && view.frameSpec !== null) {
      const spec = view.frameSpec;
      const element = document.createElement('iframe');
      element.src = spec.src;
      element.title = spec.title;
      element.setAttribute('sandbox', spec.sandbox);
      element.allow = spec.allow;
      element.referrerPolicy = spec.referrerPolicy;
      element.style.cssText = 'width: 480px; height: 320px; border: 0;';
      document.body.append(element);
      frame = element;
      frameKey = view.frameKey;
      detach = controller.attachFrame(element);
    }
  };

  controller.subscribe(render);
  controller.start();
  render();
  play = controller.play;
  readView = controller.getView;
}

window.zappyoHarness = {
  start,
  play: () => {
    play();
  },
  view: () => {
    const view = readView();
    return {
      state: view?.snapshot.state ?? 'not started',
      progress: view?.progress ?? null,
      problem: view?.problem ?? null,
    };
  },
  messages: () => [...messages],
};
