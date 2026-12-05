/**
 * Runs once when the admin panel's server starts. Reading the configuration here makes a missing or
 * malformed environment variable stop the server at start, with the variable's name, instead of on the
 * first page.
 */
export async function register(): Promise<void> {
  // eslint-disable-next-line no-restricted-properties -- Next.js's runtime flag, not configuration.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('./lib/env');
    getEnv();
  }
}
