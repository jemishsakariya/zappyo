/*
 * Loads Cloudflare Turnstile, the bot check of the public forms (decision 0029), only when a page with a
 * protected form shows its widget. The script is added once, rendered explicitly (`render=explicit`),
 * and its API on `window.turnstile` is checked before use. The proxy allows its origin in the Content
 * Security Policy on those pages only (lib/page-csp-sources.ts).
 */

/** Turnstile's script, in explicit mode: nothing renders until we call `turnstile.render`. */
export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** The id of the one `<script>` element, so a second widget on the page reuses it. */
export const TURNSTILE_SCRIPT_ID = 'zappyo-bot-check-script';

/** How long the script may take before the widget says it could not load. */
export const TURNSTILE_SCRIPT_TIMEOUT_MS = 15_000;

/** The options we render the widget with (Turnstile's own names). */
export type TurnstileRenderOptions = {
  sitekey: string;
  /** The widget passed: the token goes in the form's request as `botCheckToken`. */
  callback: (token: string) => void;
  /** The token is too old; the widget fetches a new one by itself. */
  'expired-callback': () => void;
  /** The check could not be done; answering `true` tells Turnstile the page handled it. */
  'error-callback': (errorCode: string) => boolean;
  /** The visitor did not finish an interactive check in time. */
  'timeout-callback': () => void;
  theme: 'light' | 'dark' | 'auto';
  size: 'flexible';
  /** We send the token ourselves, so no hidden input is added to the form. */
  'response-field': boolean;
};

/** The part of Turnstile's browser API we use. */
export type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string | null | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

/** The script did not load: blocked, offline, or too slow. */
export class BotCheckUnavailableError extends Error {
  constructor() {
    super('The bot check could not be loaded.');
    this.name = 'BotCheckUnavailableError';
  }
}

function isTurnstileApi(value: unknown): value is TurnstileApi {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'render') === 'function' &&
    typeof Reflect.get(value, 'reset') === 'function' &&
    typeof Reflect.get(value, 'remove') === 'function'
  );
}

/** Turnstile's API once its script has run; `null` before. */
export function currentTurnstile(): TurnstileApi | null {
  const value: unknown = Reflect.get(window, 'turnstile');
  return isTurnstileApi(value) ? value : null;
}

/** The page's Turnstile `<script>`, added now if it is not there yet. */
function turnstileScript(): HTMLScriptElement {
  const existing = document.getElementById(TURNSTILE_SCRIPT_ID);
  if (existing instanceof HTMLScriptElement) {
    return existing;
  }
  const script = document.createElement('script');
  script.id = TURNSTILE_SCRIPT_ID;
  script.src = TURNSTILE_SCRIPT_URL;
  script.async = true;
  document.head.append(script);
  return script;
}

/**
 * Turnstile's API, loading its script first when the page does not have it yet. Rejects with
 * `BotCheckUnavailableError` when the script fails or takes longer than `timeoutMs`; the script element is
 * removed then, so a later call tries again.
 */
export function loadTurnstile(timeoutMs = TURNSTILE_SCRIPT_TIMEOUT_MS): Promise<TurnstileApi> {
  const ready = currentTurnstile();
  if (ready !== null) {
    return Promise.resolve(ready);
  }
  const script = turnstileScript();
  return new Promise((resolve, reject) => {
    const stopWaiting = (): void => {
      clearTimeout(timer);
      script.removeEventListener('load', handleLoad);
      script.removeEventListener('error', handleFailure);
    };
    function handleFailure(): void {
      stopWaiting();
      script.remove();
      reject(new BotCheckUnavailableError());
    }
    function handleLoad(): void {
      const api = currentTurnstile();
      if (api === null) {
        handleFailure();
        return;
      }
      stopWaiting();
      resolve(api);
    }
    const timer = setTimeout(handleFailure, timeoutMs);
    script.addEventListener('load', handleLoad);
    script.addEventListener('error', handleFailure);
  });
}
