/**
 * Developers in browser tests (P6-AD-11). A developer is made by their first submission and the public
 * submission routes come later in Phase 6, so a test writes one developer and one submission straight in
 * PostgreSQL, and can name a game it made as the developer's. Everything is deleted when the test ends.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { requiredEnv } from './test-env';

export type TestDeveloper = { id: string; name: string; email: string };

async function withClient<Result>(run: (client: pg.Client) => Promise<Result>): Promise<Result> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** A verified developer with one submission waiting for review, and the game, when given, as theirs. */
export async function seedDeveloper(
  developer: { name: string; email: string; internalNotes?: string },
  options: { submissionTitle: string; gameId?: string },
): Promise<TestDeveloper> {
  // Ids are UUID v7, like the ones the API creates.
  const id = await withClient(async (client) => {
    const inserted = await client.query<{ id: string }>(
      `insert into developers (id, name, contact_name, email, website, is_email_verified,
                               email_verified_at, internal_notes, updated_at)
       values (uuidv7(), $1, 'Test Contact', $2, 'https://studio.example.test', true, now(), $3, now())
       returning id`,
      [developer.name, developer.email, developer.internalNotes ?? ''],
    );
    const developerId = inserted.rows[0]?.id ?? '';
    await client.query(
      `insert into game_submissions (id, developer_id, status, game_title, description, game_type,
                                     has_distribution_rights, accepted_terms_at,
                                     accepted_terms_version, email_verified_at, idempotency_key,
                                     updated_at)
       values (uuidv7(), $1, 'PENDING_REVIEW', $2, 'A test submission.', 'HTML5', true, now(),
               'developer-terms@r1', now(), $3, now())`,
      [developerId, options.submissionTitle, randomUUID()],
    );
    if (options.gameId !== undefined) {
      await client.query('update games set developer_id = $1 where id = $2', [
        developerId,
        options.gameId,
      ]);
    }
    return developerId;
  });
  return { id, ...developer };
}

/** Deletes the developer, their submissions, and their link to any game. */
export async function deleteDeveloper(developerId: string): Promise<void> {
  await withClient(async (client) => {
    await client.query('update games set developer_id = null where developer_id = $1', [
      developerId,
    ]);
    await client.query('delete from game_submissions where developer_id = $1', [developerId]);
    await client.query('delete from developers where id = $1', [developerId]);
  });
}
