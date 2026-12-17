import { captureError } from '@zappyo/monitoring';

/** Where on the website an error was caught. */
export type ErrorSource = 'page-boundary' | 'global-boundary' | 'api-contract';

/**
 * Reports an error caught on the website to the error tracker this page started (P8-FE-08): the server's
 * in a server render, the browser's once the visitor's consent allows it. Without either it does nothing.
 * Tags are short facts (`requestId`, `apiPath`), never an address with its query string.
 */
export function reportError(
  error: unknown,
  source: ErrorSource,
  tags: Readonly<Record<string, string>> = {},
): void {
  captureError(error, { tags: { source, ...tags } });
}

/** The digest Next.js gives a server error in place of its message, if the error has one. */
export function digestTagOf(error: unknown): Record<string, string> {
  if (typeof error !== 'object' || error === null || !('digest' in error)) {
    return {};
  }
  return typeof error.digest === 'string' ? { digest: error.digest } : {};
}
