'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { loadTurnstile, type TurnstileApi } from '../lib/turnstile-script';

/**
 * Where the check is: `loading` (the script), `ready` (the widget waits for the visitor or works on its
 * own), `passed` (a token is ready to send), `failed` (the widget gave up) or `unavailable` (the script
 * could not load).
 */
export type BotCheckStatus = 'loading' | 'ready' | 'passed' | 'failed' | 'unavailable';

/** What a form gets from `useBotCheck`; pass it to `BotCheck` to draw the widget. */
export type BotCheckControl = {
  /** The token to send as `botCheckToken`; `null` until the check passed. */
  token: string | null;
  status: BotCheckStatus;
  /**
   * Clears the token and runs the check again. Call it after the API refused a submit: a token is good
   * for one request only.
   */
  reset: () => void;
  /** Loads the script again after it could not load. */
  retry: () => void;
  /** The element the widget renders in (`BotCheck` sets it). */
  placeWidget: (element: HTMLDivElement | null) => void;
};

type RenderedWidget = { api: TurnstileApi; widgetId: string };

/** The site's theme as Turnstile names it. */
function widgetTheme(): 'light' | 'dark' | 'auto' {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'auto';
}

/**
 * The bot check of one form (decision 0029): loads Turnstile on demand, renders the widget explicitly
 * into `BotCheck`'s element with `siteKey`, and keeps the token it gives.
 */
export function useBotCheck(siteKey: string): BotCheckControl {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<BotCheckStatus>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const rendered = useRef<RenderedWidget | null>(null);

  useEffect(() => {
    if (container === null) {
      return undefined;
    }
    let isCurrent = true;
    const showFailure = (next: BotCheckStatus): void => {
      setToken(null);
      setStatus(next);
    };
    loadTurnstile().then(
      (api) => {
        if (!isCurrent) {
          return;
        }
        const widgetId = api.render(container, {
          sitekey: siteKey,
          callback: (newToken) => {
            setToken(newToken);
            setStatus('passed');
          },
          'expired-callback': () => {
            showFailure('ready');
          },
          'timeout-callback': () => {
            showFailure('ready');
          },
          'error-callback': () => {
            showFailure('failed');
            return true;
          },
          theme: widgetTheme(),
          size: 'flexible',
          'response-field': false,
        });
        if (typeof widgetId !== 'string') {
          showFailure('unavailable');
          return;
        }
        rendered.current = { api, widgetId };
        setStatus('ready');
      },
      () => {
        if (isCurrent) {
          showFailure('unavailable');
        }
      },
    );
    return () => {
      isCurrent = false;
      const widget = rendered.current;
      rendered.current = null;
      widget?.api.remove(widget.widgetId);
    };
  }, [container, siteKey, loadAttempt]);

  const reset = useCallback((): void => {
    setToken(null);
    const widget = rendered.current;
    if (widget === null) {
      return;
    }
    setStatus('ready');
    widget.api.reset(widget.widgetId);
  }, []);

  const retry = useCallback((): void => {
    setToken(null);
    setStatus('loading');
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  return { token, status, reset, retry, placeWidget: setContainer };
}
