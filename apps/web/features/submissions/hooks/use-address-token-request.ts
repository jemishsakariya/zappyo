'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { isTokenShaped, takeTokenFromAddress } from '../lib/address-token';

/** Where a request made with the page's emailed token stands. */
export type TokenRequest<T> =
  | { kind: 'reading' }
  /** The address had no token, or not one of a token's shape: nothing was sent. */
  | { kind: 'no-token' }
  | { kind: 'done'; token: string; value: T }
  | { kind: 'failed'; token: string; error: unknown };

export type TokenRequestControl<T> = {
  request: TokenRequest<T>;
  /** Asks the API again with the same token (after a lost connection, or to read a new status). */
  again: () => void;
};

async function run<T>(
  token: string | null,
  send: (token: string) => Promise<T>,
): Promise<TokenRequest<T>> {
  if (!isTokenShaped(token)) {
    return { kind: 'no-token' };
  }
  try {
    return { kind: 'done', token, value: await send(token) };
  } catch (error) {
    return { kind: 'failed', token, error };
  }
}

/**
 * Takes the token out of the address once (decision 0028 section 8) and sends it with `send`, a function
 * defined once at module level. The token stays in this component's memory only. One request per try,
 * even when React runs the effect twice in development: a verify token works once.
 */
export function useAddressTokenRequest<T>(
  send: (token: string) => Promise<T>,
): TokenRequestControl<T> {
  const [request, setRequest] = useState<TokenRequest<T>>({ kind: 'reading' });
  const [attempt, setAttempt] = useState(0);
  const token = useRef<string | null | undefined>(undefined);
  const pending = useRef<{ attempt: number; result: Promise<TokenRequest<T>> } | null>(null);

  useEffect(() => {
    if (token.current === undefined) {
      token.current = takeTokenFromAddress(window);
    }
    if (pending.current?.attempt !== attempt) {
      pending.current = { attempt, result: run(token.current, send) };
    }
    let isCurrent = true;
    void pending.current.result.then((next) => {
      if (isCurrent) {
        setRequest(next);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [attempt, send]);

  const again = useCallback(() => {
    setRequest({ kind: 'reading' });
    setAttempt((current) => current + 1);
  }, []);

  return { request, again };
}
