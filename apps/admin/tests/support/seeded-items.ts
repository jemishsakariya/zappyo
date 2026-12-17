/**
 * The items the route tables' placeholders name (`:game`, `:build`, `:category`, `:collection`, `:page`,
 * `:post`, `:submission`), written straight to PostgreSQL for a spec that opens every route: the role
 * matrix (P8-AD-01) and the accessibility scan (P8-AD-03). `deleteSeededItems` removes them again.
 */
import { randomBytes } from 'node:crypto';

import pg from 'pg';

import { requiredEnv } from './test-env';

export interface SeededItems {
  gameId: string;
  buildId: string;
  categoryId: string;
  collectionId: string;
  pageId: string;
  postId: string;
  developerId: string;
  submissionId: string;
}

/** Runs SQL on the test database. */
export async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** The id of the row an `insert … returning id` wrote. */
function idOf(result: pg.QueryResult<{ id: string }>): string {
  return result.rows[0]?.id ?? '';
}

/**
 * A draft game with a READY build in a category of its own, a draft collection, a draft CMS page, a draft
 * blog post and a developer's submission waiting for review (without files). `label` starts every title,
 * so a failure names the spec that made the rows.
 */
export async function seedItems(label: string): Promise<SeededItems> {
  const key = randomBytes(4).toString('hex');
  const slug = `${label.toLowerCase().replaceAll(' ', '-')}-${key}`;
  const title = `${label} ${key}`;
  return withDatabase(async (client) => {
    const gameId = idOf(
      await client.query<{ id: string }>(
        `insert into games (id, game_key, slug, title, integration_method, updated_at)
         values (uuidv7(), $1, $2, $3, 'ZIP_UPLOAD', now()) returning id`,
        [`sd${key}`, slug, `${title} game`],
      ),
    );
    const buildId = idOf(
      await client.query<{ id: string }>(
        `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point,
                                  updated_at)
         values (uuidv7(), $1, 1, 'READY', $2, 'index.html', now()) returning id`,
        [gameId, `games/sd${key}/builds/`],
      ),
    );
    const categoryId = idOf(
      await client.query<{ id: string }>(
        `insert into categories (id, slug, name, updated_at)
         values (uuidv7(), $1, $2, now()) returning id`,
        [slug, title],
      ),
    );
    await client.query(
      `insert into game_categories (game_id, category_id, updated_at) values ($1, $2, now())`,
      [gameId, categoryId],
    );
    await client.query('update games set primary_category_id = $2 where id = $1', [
      gameId,
      categoryId,
    ]);
    const collectionId = idOf(
      await client.query<{ id: string }>(
        `insert into collections (id, slug, title, updated_at)
         values (uuidv7(), $1, $2, now()) returning id`,
        [slug, title],
      ),
    );
    const pageId = idOf(
      await client.query<{ id: string }>(
        `insert into content_pages (id, slug, title, content_html, updated_at)
         values (uuidv7(), $1, $2, '<h2>About</h2><p>Some words to read.</p>', now()) returning id`,
        [slug, title],
      ),
    );
    const postId = idOf(
      await client.query<{ id: string }>(
        `insert into blog_posts (id, slug, title, content_html, updated_at)
         values (uuidv7(), $1, $2, '<h2>About</h2><p>Some words to read.</p>', now()) returning id`,
        [slug, title],
      ),
    );
    const developerId = idOf(
      await client.query<{ id: string }>(
        `insert into developers (id, name, email, is_email_verified, email_verified_at, updated_at)
         values (uuidv7(), $1, $2, true, now(), now()) returning id`,
        [title, `${slug}@example.test`],
      ),
    );
    const submissionId = idOf(
      await client.query<{ id: string }>(
        `insert into game_submissions (id, developer_id, status, game_title, description, game_type,
                                       has_distribution_rights, accepted_terms_at,
                                       accepted_terms_version, email_verified_at, idempotency_key,
                                       updated_at)
         values (uuidv7(), $1, 'PENDING_REVIEW', $2, 'A submission made by a browser test.', 'HTML5',
                 true, now(), 'developer-terms@r1', now(), gen_random_uuid(), now())
         returning id`,
        [developerId, title],
      ),
    );
    return {
      gameId,
      buildId,
      categoryId,
      collectionId,
      pageId,
      postId,
      developerId,
      submissionId,
    };
  });
}

/** Removes what `seedItems` wrote. */
export async function deleteSeededItems(seeded: SeededItems): Promise<void> {
  await withDatabase(async (client) => {
    await client.query('delete from games where id = $1', [seeded.gameId]);
    await client.query('delete from categories where id = $1', [seeded.categoryId]);
    await client.query('delete from collections where id = $1', [seeded.collectionId]);
    await client.query('delete from content_pages where id = $1', [seeded.pageId]);
    await client.query('delete from blog_posts where id = $1', [seeded.postId]);
    await client.query('delete from game_submissions where id = $1', [seeded.submissionId]);
    await client.query('delete from developers where id = $1', [seeded.developerId]);
  });
}

/** Puts the seeded ids in a route of the tables. */
export function withSeededIds(route: string, seeded: SeededItems): string {
  return route
    .replace(':game', seeded.gameId)
    .replace(':build', seeded.buildId)
    .replace(':category', seeded.categoryId)
    .replace(':collection', seeded.collectionId)
    .replace(':page', seeded.pageId)
    .replace(':post', seeded.postId)
    .replace(':submission', seeded.submissionId);
}
