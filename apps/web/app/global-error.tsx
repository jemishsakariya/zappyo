'use client';

import { useEffect, type JSX } from 'react';

import { ErrorState } from '@zappyo/ui';

import { digestTagOf, reportError } from '@/features/monitoring';
import { bricolage, jetbrainsMono } from '@/lib/fonts';

import '@/styles/globals.css';

type GlobalErrorProps = {
  /** Never shown; reported to the error tracker (P8-FE-08). */
  error: unknown;
  retry: () => void;
};

/**
 * The last-resort page, used only when the root layout itself fails. It replaces the whole document, so
 * it brings its own `<html>`, styles and fonts, uses the default dark theme and depends on nothing that
 * could have failed (no settings, no shell).
 */
export default function GlobalError({ error, retry }: GlobalErrorProps): JSX.Element {
  useEffect(() => {
    reportError(error, 'global-boundary', digestTagOf(error));
  }, [error]);

  return (
    <html lang="en" data-theme="dark" className={`${bricolage.variable} ${jetbrainsMono.variable}`}>
      <body>
        <title>Something went wrong</title>
        <main className="mx-auto flex min-h-dvh max-w-150 flex-col justify-center p-6">
          <ErrorState
            titleLevel={1}
            title="Something went wrong"
            description="Zappyo could not be loaded. Please try again in a moment."
            onRetry={retry}
          />
        </main>
      </body>
    </html>
  );
}
