import 'server-only';

/**
 * A warning in the website server's log, one JSON line (the container's log collects it). For things that
 * do not stop the page but someone should look at, such as an API answer part the website cannot read.
 */
export function logServerWarning(
  message: string,
  details: Readonly<Record<string, unknown>>,
): void {
  // The server's own log is the destination here; nothing reaches the browser.
  // eslint-disable-next-line no-console
  console.warn(
    JSON.stringify({ level: 'warn', time: new Date().toISOString(), message, ...details }),
  );
}
