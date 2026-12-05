'use client';

import type { JSX } from 'react';

import { ErrorState } from '@zappyo/ui';

type ErrorPageProps = {
  /** Never shown: in production it carries only a digest, and the page must not show internals. */
  error: unknown;
  /** Fetches and renders the page again. */
  retry: () => void;
};

/**
 * What a page shows when it fails to render, for example because the API is down. The shell stays; the
 * message is friendly and has no stack trace or error code (routing-and-rendering.md section 6).
 */
export default function ErrorPage({ retry }: ErrorPageProps): JSX.Element {
  return (
    <ErrorState
      titleLevel={1}
      title="Something went wrong"
      description="This page could not be loaded. Please try again in a moment."
      onRetry={retry}
    />
  );
}
