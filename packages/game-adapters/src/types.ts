/**
 * What every adapter shares (kyp/frontend/game-player.md section 4). The player talks only to
 * `GameAdapter`; supporting a new kind of game means adding an adapter and registering it.
 */
import type { SdkCapability, ZappyoMessage } from '@zappyo/game-sdk';
import type { IntegrationMethod } from '@zappyo/validation';

import type { CheckResult, GameRequirements } from './checks/checks.js';
import type { BrowserEnvironment } from './checks/environment.js';
import type { FrameGame, FrameHosting, FrameSpec } from './frame/frame-builder.js';
import type {
  HostDropReason,
  HostMessenger,
  GameWindow,
  HostWindow,
} from './messaging/host-messenger.js';
import type { ReadySignal } from './player/player-machine.js';

/** What every playable game has (game-player.md section 2). */
interface PlayableGameBase
  extends Omit<FrameGame, 'buildId' | 'entryPoint' | 'runtimeParameters'>, GameRequirements {
  /** The SDK features this game may use. */
  readonly capabilities: readonly SdkCapability[];
  readonly loadingTimeoutSeconds: number;
  /** Unity: the size of the build's `.data` and `.wasm` files in MB (the runtime config's memory hint). */
  readonly minMemoryMb: number | null;
  /** The stage's shape, `width:height` (`AspectRatioSchema`), for example `16:9`. */
  readonly aspectRatio: string;
  /** Images for the idle and loading screens; `null` when the game has none. */
  readonly iconUrl: string | null;
  readonly artworkUrl: string | null;
}

/** A game whose build we host on the game domain. */
export interface HostedPlayableGame
  extends PlayableGameBase, Pick<FrameGame, 'buildId' | 'entryPoint' | 'runtimeParameters'> {
  readonly integrationMethod: Exclude<IntegrationMethod, 'EXTERNAL_URL'>;
}

/** A game on a trusted external site (Method C): a URL, no build. */
export interface ExternalPlayableGame extends PlayableGameBase {
  readonly integrationMethod: 'EXTERNAL_URL';
  readonly externalUrl: string;
}

/** The fields of a playable game the player reads (game-player.md section 2). */
export type PlayableGame = HostedPlayableGame | ExternalPlayableGame;

/** Something the visitor should know before playing, which does not stop the game. */
export const LOAD_WARNINGS = ['large-build-on-phone'] as const;
export type LoadWarning = (typeof LOAD_WARNINGS)[number];

export type AdapterName = 'hosted-html5' | 'unity-webgl' | 'external-iframe' | 'custom';

/** The parts of an `iframe` element an adapter uses. A real `HTMLIFrameElement` has all of them. */
export interface FrameElement {
  readonly contentWindow: GameWindow | null;
  addEventListener(type: 'load', listener: () => void): void;
  removeEventListener(type: 'load', listener: () => void): void;
}

/** What an adapter needs to follow one frame load. */
export interface AttachContext {
  readonly game: PlayableGame;
  /** The frame, already in the page with the attributes of `frameSpec`. */
  readonly frame: FrameElement;
  /** The spec the frame was created from: messages are expected from the origin of its `src`. */
  readonly frameSpec: FrameSpec;
  /** The page's own window, where the game's messages arrive. */
  readonly host: HostWindow;
  readonly now?: () => number;
}

/** What an adapter reports while the frame loads and runs. */
export interface AdapterCallbacks {
  /** Loading progress from the game, 0 to 100. Only before ready. */
  readonly onProgress: (percent: number) => void;
  /** The game can be shown, and what said so. Once per frame load. */
  readonly onReady: (signal: ReadySignal) => void;
  /** The game reported a fatal error (the SDK's `fatal_error`), while loading or playing. */
  readonly onFatalError: (message: string) => void;
  /** Every message that passed the host's checks, for lifecycle events, requests and the debug log. */
  readonly onMessage: (message: ZappyoMessage) => void;
  /** Every dropped message, with the reason, for the debug log. */
  readonly onDrop?: (reason: HostDropReason, data: unknown) => void;
}

/** One frame load, followed. */
export interface AdapterHandle {
  /** Answers the game's requests and sends it pause, resume and mute. */
  readonly messenger: HostMessenger;
  /** Stops following the frame. Call it before the frame is replaced or removed. */
  readonly detach: () => void;
}

/** Loads one kind of game inside the player. */
export interface GameAdapter {
  /** Unique name. */
  readonly name: AdapterName;
  /** True when this adapter should load the game. */
  readonly canHandle: (game: PlayableGame) => boolean;
  /** Whether this browser and device can run the game, and why not. */
  readonly checkSupport: (game: PlayableGame, environment: BrowserEnvironment) => CheckResult;
  /** What the visitor should know before playing here; the game still loads. The UI owns the wording. */
  readonly warnings: (
    game: PlayableGame,
    environment: BrowserEnvironment,
  ) => readonly LoadWarning[];
  /** The iframe's attributes. Throws `FrameBuildError` when they cannot be built safely. */
  readonly buildFrame: (game: PlayableGame, hosting: FrameHosting) => FrameSpec;
  /** Starts following one frame load. */
  readonly attach: (context: AttachContext, callbacks: AdapterCallbacks) => AdapterHandle;
}
