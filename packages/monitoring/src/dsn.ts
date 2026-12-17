/**
 * Reading a Sentry DSN (`https://<public key>@<ingest host>/<project id>`). The public key is not a secret:
 * browsers send it with every report.
 */

/** Whether a value is a DSN Sentry can send to: http(s), a public key, a host and a numeric project id. */
export function isSentryDsn(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    url.username !== '' &&
    url.password === '' &&
    /^\/(?:[\w-]+\/)*\d+$/.test(url.pathname) &&
    url.search === '' &&
    url.hash === ''
  );
}

/**
 * The origin browsers send reports to, for the Content Security Policy's `connect-src`: the DSN's scheme,
 * host and port. `null` for a value that is not a DSN.
 */
export function ingestOriginOf(dsn: string): string | null {
  return isSentryDsn(dsn) ? new URL(dsn).origin : null;
}
