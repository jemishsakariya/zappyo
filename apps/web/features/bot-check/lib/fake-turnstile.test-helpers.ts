import { vi, type Mock } from 'vitest';

import {
  TURNSTILE_SCRIPT_ID,
  type TurnstileApi,
  type TurnstileRenderOptions,
} from './turnstile-script';

/** A fake Turnstile API, the widgets it rendered, and the options of the newest one. */
export type FakeTurnstile = {
  api: TurnstileApi & {
    render: Mock<TurnstileApi['render']>;
    reset: Mock<TurnstileApi['reset']>;
    remove: Mock<TurnstileApi['remove']>;
  };
  rendered: { container: HTMLElement; options: TurnstileRenderOptions }[];
  latest: () => TurnstileRenderOptions;
};

/** A stand-in for Turnstile's browser API that records how the widget was rendered. */
export function fakeTurnstile(): FakeTurnstile {
  const rendered: { container: HTMLElement; options: TurnstileRenderOptions }[] = [];
  const api = {
    render: vi.fn<TurnstileApi['render']>((container, options) => {
      rendered.push({ container, options });
      return `widget-${String(rendered.length)}`;
    }),
    reset: vi.fn<TurnstileApi['reset']>(),
    remove: vi.fn<TurnstileApi['remove']>(),
  };
  /** The options of the newest widget. */
  const latest = (): TurnstileRenderOptions => {
    const last = rendered.at(-1);
    if (last === undefined) {
      throw new Error('No widget was rendered.');
    }
    return last.options;
  };
  return { api, rendered, latest };
}

/** The page's Turnstile `<script>`, or `null`. */
export function turnstileScriptElement(): HTMLScriptElement | null {
  const script = document.getElementById(TURNSTILE_SCRIPT_ID);
  return script instanceof HTMLScriptElement ? script : null;
}

/** Plays the script loading: Turnstile's API appears on `window`, then the `load` event fires. */
export function finishLoading(api: TurnstileApi): void {
  Reflect.set(window, 'turnstile', api);
  turnstileScriptElement()?.dispatchEvent(new Event('load'));
}

/** Plays the script failing to load (blocked or offline). */
export function failLoading(): void {
  turnstileScriptElement()?.dispatchEvent(new Event('error'));
}

/** Removes the API and the script, as on a fresh page. */
export function forgetTurnstile(): void {
  Reflect.deleteProperty(window, 'turnstile');
  turnstileScriptElement()?.remove();
}
