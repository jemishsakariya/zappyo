/**
 * What the pre-load checks need to know about the visitor's browser and device
 * (kyp/frontend/game-player.md section 7), and how it is read from a real browser.
 *
 * The checks take a `BrowserEnvironment`, never the browser itself, so they are tested with plain objects.
 */
import type { SupportedDevice } from '@zappyo/validation';

export type WebGLSupport = 'none' | 'webgl1' | 'webgl2';

export interface BrowserEnvironment {
  readonly deviceType: SupportedDevice;
  readonly hasKeyboard: boolean;
  readonly webgl: WebGLSupport;
  readonly hasWebAssembly: boolean;
  readonly orientation: 'LANDSCAPE' | 'PORTRAIT';
  readonly isOnline: boolean;
}

/** A screen whose shorter side is at least this many CSS pixels is a tablet, not a phone. */
export const TABLET_MIN_SHORT_SIDE = 600;

/** The parts of `window` that `detectEnvironment` reads. A real `window` has all of them. */
export interface BrowserWindow {
  readonly navigator: { readonly onLine: boolean };
  readonly screen: { readonly width: number; readonly height: number };
  readonly document: { createElement(tagName: 'canvas'): CanvasLike };
  matchMedia(query: string): { readonly matches: boolean };
  readonly WebAssembly?: unknown;
}

/** The part of a canvas that `detectEnvironment` uses. */
export interface CanvasLike {
  getContext(contextId: 'webgl2' | 'webgl'): WebGLContextLike | null;
}

interface WebGLContextLike {
  getExtension(name: 'WEBGL_lose_context'): { loseContext(): void } | null;
}

/**
 * Reads the environment from a real browser window.
 *
 * - Device: a device whose only pointers are coarse (touch) is a phone or a tablet, told apart by the
 *   shorter side of its screen; any device with a fine pointer (mouse, trackpad) is a desktop.
 * - Keyboard: browsers cannot tell whether a keyboard is attached, so only a desktop is taken to have one.
 * - WebGL: tries a WebGL 2 context, then WebGL 1, on a canvas that is never added to the page, and frees
 *   the context at once.
 */
export function detectEnvironment(browser: BrowserWindow): BrowserEnvironment {
  const isTouchOnly = !browser.matchMedia('(any-pointer: fine)').matches;
  const shortSide = Math.min(browser.screen.width, browser.screen.height);
  let deviceType: SupportedDevice = 'DESKTOP';
  if (isTouchOnly) {
    deviceType = shortSide >= TABLET_MIN_SHORT_SIDE ? 'TABLET' : 'PHONE';
  }
  return {
    deviceType,
    hasKeyboard: deviceType === 'DESKTOP',
    webgl: detectWebGL(browser),
    hasWebAssembly: typeof browser.WebAssembly === 'object' && browser.WebAssembly !== null,
    orientation: browser.matchMedia('(orientation: portrait)').matches ? 'PORTRAIT' : 'LANDSCAPE',
    isOnline: browser.navigator.onLine,
  };
}

function detectWebGL(browser: BrowserWindow): WebGLSupport {
  const levels = [
    ['webgl2', 'webgl2'],
    ['webgl', 'webgl1'],
  ] as const;
  try {
    for (const [contextId, support] of levels) {
      const context = browser.document.createElement('canvas').getContext(contextId);
      if (context !== null) {
        // Browsers allow only a few live WebGL contexts; the game needs them more than this test does.
        context.getExtension('WEBGL_lose_context')?.loseContext();
        return support;
      }
    }
  } catch {
    // Some browsers throw instead of returning null when WebGL is switched off.
  }
  return 'none';
}
