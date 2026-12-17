'use client';

import { useEffect, type JSX } from 'react';

import { ErrorState } from '@zappyo/ui';

import { digestTagOf, reportError } from '@/features/monitoring';

type ErrorPageProps = {
  /**
   * Never shown: in production it carries only a digest, and the page must not show internals. Reported to
   * the error tracker (P8-FE-08).
   */
  error: unknown;
  /** Fetches and renders the page again. */
  retry: () => void;
};

/**
 * What a page shows when it fails to render, for example because the API is down. The shell stays; the
 * message is friendly and has no stack trace or error code (routing-and-rendering.md section 6).
 */
export default function ErrorPage({ error, retry }: ErrorPageProps): JSX.Element {
  useEffect(() => {
    reportError(error, 'page-boundary', digestTagOf(error));
  }, [error]);

  return (
    <ErrorState
      titleLevel={1}
      title="Something went wrong"
      description="This page could not be loaded. Please try again in a moment."
      onRetry={retry}
    />
  );
}
