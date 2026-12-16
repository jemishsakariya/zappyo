'use client';

import { useCallback, useRef } from 'react';

import { attemptFor, type FormSendAttempt } from '@/lib/idempotency-key';

/** What a form gets from `useIdempotencyKey`. */
export type IdempotencyKeys = {
  /** The key to send `body` with: kept while the same data is retried, new for changed data. */
  keyFor: (body: Readonly<Record<string, unknown>>) => string;
  /** Forgets the key after a success, so the next message gets a new one even with the same text. */
  forget: () => void;
};

/** The `Idempotency-Key` of one form, kept across its sends (`lib/idempotency-key.ts`). */
export function useIdempotencyKey(): IdempotencyKeys {
  const attempt = useRef<FormSendAttempt | null>(null);
  const keyFor = useCallback((body: Readonly<Record<string, unknown>>): string => {
    attempt.current = attemptFor(attempt.current, body);
    return attempt.current.key;
  }, []);
  const forget = useCallback((): void => {
    attempt.current = null;
  }, []);
  return { keyFor, forget };
}
