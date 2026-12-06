/** A variable of the root .env, which playwright.config.ts loads before the tests start. */
export function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for the browser tests (see .env.example).`);
  }
  return value;
}
