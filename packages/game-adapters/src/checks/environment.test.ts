import { describe, expect, it } from 'vitest';

import {
  detectEnvironment,
  TABLET_MIN_SHORT_SIDE,
  type BrowserWindow,
  type CanvasLike,
} from './environment.js';

type ContextId = 'webgl2' | 'webgl';

/** A fake browser window: which media queries match, the screen, and which WebGL contexts exist. */
function fakeWindow(
  options: {
    finePointer?: boolean;
    portrait?: boolean;
    screen?: { width: number; height: number };
    contexts?: readonly ContextId[];
    throwOnContext?: boolean;
    onLine?: boolean;
    webAssembly?: unknown;
  } = {},
) {
  const lostContexts: ContextId[] = [];
  const canvas: CanvasLike = {
    getContext(contextId) {
      if (options.throwOnContext === true) {
        throw new Error('WebGL is switched off');
      }
      if (!(options.contexts ?? ['webgl2', 'webgl']).includes(contextId)) {
        return null;
      }
      return {
        getExtension: () => ({
          loseContext: () => {
            lostContexts.push(contextId);
          },
        }),
      };
    },
  };
  const browser: BrowserWindow = {
    navigator: { onLine: options.onLine ?? true },
    screen: options.screen ?? { width: 1920, height: 1080 },
    document: { createElement: () => canvas },
    matchMedia: (query) => ({
      matches:
        (query === '(any-pointer: fine)' && (options.finePointer ?? true)) ||
        (query === '(orientation: portrait)' && options.portrait === true),
    }),
    ...('webAssembly' in options ? { WebAssembly: options.webAssembly } : { WebAssembly: {} }),
  };
  return { browser, lostContexts };
}

describe('detectEnvironment', () => {
  it('reads a desktop with a mouse as a desktop with a keyboard', () => {
    expect(detectEnvironment(fakeWindow().browser)).toEqual({
      deviceType: 'DESKTOP',
      hasKeyboard: true,
      webgl: 'webgl2',
      hasWebAssembly: true,
      orientation: 'LANDSCAPE',
      isOnline: true,
    });
  });

  it('tells a phone from a tablet by the short side of a touch-only screen', () => {
    const phone = fakeWindow({
      finePointer: false,
      portrait: true,
      screen: { width: 390, height: 844 },
    });
    expect(detectEnvironment(phone.browser)).toMatchObject({
      deviceType: 'PHONE',
      hasKeyboard: false,
      orientation: 'PORTRAIT',
    });
    const side = TABLET_MIN_SHORT_SIDE;
    const tablet = fakeWindow({ finePointer: false, screen: { width: side + 400, height: side } });
    expect(detectEnvironment(tablet.browser)).toMatchObject({
      deviceType: 'TABLET',
      hasKeyboard: false,
    });
    const smallTablet = fakeWindow({
      finePointer: false,
      screen: { width: 900, height: side - 1 },
    });
    expect(detectEnvironment(smallTablet.browser).deviceType).toBe('PHONE');
  });

  it('takes a touch screen with a mouse or trackpad for a desktop', () => {
    const laptop = fakeWindow({ finePointer: true, screen: { width: 390, height: 844 } });
    expect(detectEnvironment(laptop.browser).deviceType).toBe('DESKTOP');
  });

  it('finds the best WebGL and frees the context it made', () => {
    const webgl2 = fakeWindow();
    expect(detectEnvironment(webgl2.browser).webgl).toBe('webgl2');
    expect(webgl2.lostContexts).toEqual(['webgl2']);

    const webgl1 = fakeWindow({ contexts: ['webgl'] });
    expect(detectEnvironment(webgl1.browser).webgl).toBe('webgl1');
    expect(webgl1.lostContexts).toEqual(['webgl']);

    expect(detectEnvironment(fakeWindow({ contexts: [] }).browser).webgl).toBe('none');
  });

  it('reads WebGL as missing when the browser throws', () => {
    expect(detectEnvironment(fakeWindow({ throwOnContext: true }).browser).webgl).toBe('none');
  });

  it('works when the context cannot be freed', () => {
    const { browser } = fakeWindow();
    browser.document.createElement = () => ({
      getContext: (contextId) => (contextId === 'webgl' ? { getExtension: () => null } : null),
    });
    expect(detectEnvironment(browser).webgl).toBe('webgl1');
  });

  it('reads WebAssembly and being online', () => {
    expect(detectEnvironment(fakeWindow({ webAssembly: undefined }).browser).hasWebAssembly).toBe(
      false,
    );
    expect(detectEnvironment(fakeWindow({ webAssembly: null }).browser).hasWebAssembly).toBe(false);
    expect(detectEnvironment(fakeWindow({ onLine: false }).browser).isOnline).toBe(false);
  });
});
