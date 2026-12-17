'use client';

import { useEffect, type JSX } from 'react';

import { captureError } from '@zappyo/monitoring';
import { ErrorState } from '@zappyo/ui';

import { bricolage, jetbrainsMono } from '@/lib/fonts';

import '@/styles/globals.css';

type GlobalErrorProps = {
  /** Never shown; reported to the error tracker, scrubbed (P8-PL-08). */
  error: unknown;
  retry: () => void;
};

/**
 * The last-resort screen, used only when the root layout itself fails. It replaces the whole document, so
 * it brings its own `<html>`, styles and fonts, uses the dark theme and shows no error details
 * (kyp/adminpanel/security.md section 13).
 */
export default function GlobalError({ error, retry }: GlobalErrorProps): JSX.Element {
  useEffect(() => {
    captureError(error, { tags: { source: 'global-boundary' } });
  }, [error]);

  return (
    <html lang="en" data-theme="dark" className={`${bricolage.variable} ${jetbrainsMono.variable}`}>
      <body>
        <title>Something went wrong · Zappyo Admin</title>
        <main className="mx-auto flex min-h-dvh max-w-150 flex-col justify-center p-6">
          <ErrorState
            titleLevel={1}
            title="Something went wrong"
            description="The admin panel could not be loaded. Please try again in a moment."
            onRetry={retry}
          />
        </main>
      </body>
    </html>
  );
}
