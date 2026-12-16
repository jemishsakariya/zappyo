import { afterEach, describe, expect, it, vi } from 'vitest';

import { BOT_CHECK_ORIGIN } from '@/lib/page-csp-sources';

import {
  failLoading,
  fakeTurnstile,
  finishLoading,
  forgetTurnstile,
  turnstileScriptElement,
} from './fake-turnstile.test-helpers';
import { BotCheckUnavailableError, loadTurnstile, TURNSTILE_SCRIPT_URL } from './turnstile-script';

afterEach(() => {
  forgetTurnstile();
  vi.useRealTimers();
});

describe('loadTurnstile', () => {
  it('adds the explicit-render script from the origin the page policy allows', async () => {
    const { api } = fakeTurnstile();
    const loading = loadTurnstile();
    const script = turnstileScriptElement();
    expect(script?.src).toBe(TURNSTILE_SCRIPT_URL);
    expect(new URL(TURNSTILE_SCRIPT_URL).searchParams.get('render')).toBe('explicit');
    expect(new URL(TURNSTILE_SCRIPT_URL).origin).toBe(BOT_CHECK_ORIGIN);
    expect(script?.async).toBe(true);
    finishLoading(api);
    await expect(loading).resolves.toBe(api);
  });

  it('adds the script once for two widgets, and not at all once the API is there', async () => {
    const { api } = fakeTurnstile();
    const first = loadTurnstile();
    const second = loadTurnstile();
    expect(document.querySelectorAll('script')).toHaveLength(1);
    finishLoading(api);
    await expect(Promise.all([first, second])).resolves.toEqual([api, api]);

    turnstileScriptElement()?.remove();
    await expect(loadTurnstile()).resolves.toBe(api);
    expect(turnstileScriptElement()).toBeNull();
  });

  it('fails when the script cannot load, and removes it so the next call tries again', async () => {
    const loading = loadTurnstile();
    failLoading();
    await expect(loading).rejects.toBeInstanceOf(BotCheckUnavailableError);
    expect(turnstileScriptElement()).toBeNull();

    const { api } = fakeTurnstile();
    const again = loadTurnstile();
    expect(turnstileScriptElement()).not.toBeNull();
    finishLoading(api);
    await expect(again).resolves.toBe(api);
  });

  it('fails when the script loads without the API', async () => {
    const loading = loadTurnstile();
    turnstileScriptElement()?.dispatchEvent(new Event('load'));
    await expect(loading).rejects.toBeInstanceOf(BotCheckUnavailableError);
  });

  it('gives up after the time limit', async () => {
    vi.useFakeTimers();
    const loading = loadTurnstile(1_000);
    const outcome = loading.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await outcome).toBeInstanceOf(BotCheckUnavailableError);
    expect(turnstileScriptElement()).toBeNull();
  });
});
