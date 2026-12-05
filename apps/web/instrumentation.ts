/**
 * Runs once when the website's server starts. Reading the config here makes a missing or malformed
 * environment variable stop the server at start, with the variable's name, instead of on the first page.
 */
export async function register(): Promise<void> {
  // eslint-disable-next-line no-restricted-properties -- Next.js's runtime flag, not configuration.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getConfig } = await import('./lib/config');
    getConfig();
  }
}
