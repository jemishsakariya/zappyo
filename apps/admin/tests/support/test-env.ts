/** A variable of the root .env, which playwright.config.ts loads before the tests start. */
export function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for the browser tests (see .env.example).`);
  }
  return value;
}

/** A variable of the root .env that may be left empty: `undefined` then. */
export function optionalEnv(name: string): string | undefined {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  return value === undefined || value === '' ? undefined : value;
}
