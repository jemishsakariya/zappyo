/** Shared by the test helpers that write straight to PostgreSQL. */
import pg from 'pg';

/** A setting from the `.env` the Playwright config loaded; the test stops when it is missing. */
export function requiredEnv(name: string): string {
  // eslint-disable-next-line no-restricted-properties -- test support reads the .env the config loaded
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} must be set for this test (see .env.example).`);
  }
  return value;
}

/** Runs `work` with a connection of its own, closed afterwards. */
export async function withClient<Result>(
  work: (client: pg.Client) => Promise<Result>,
): Promise<Result> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
