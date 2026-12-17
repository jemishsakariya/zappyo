/**
 * The demo seed's blog post (P8-FE-01): published once, so Lighthouse and the JavaScript budget measure a
 * blog post page, and never written over an admin's post with the same slug. Runs on the local database
 * inside a transaction that is always rolled back, so nothing it does stays. Needs the migrations
 * (`pnpm run setup`).
 */
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { readServicesEnv } from '../lib/env.js';
import { DEMO_BLOG_POST } from './demo-catalog.js';
import { ensureDemoBlogPost, type DemoSeedReport } from './seed-demo.js';

const env = readServicesEnv();
const client = new pg.Client({ connectionString: env.DATABASE_URL });
const NOW = new Date('2026-12-17T10:00:00.000Z');

function emptyReport(): DemoSeedReport {
  return { categoriesCreated: [], gamesCreated: [], adPlacementsEnabled: [], blogPostsCreated: [] };
}

async function demoPosts(): Promise<{ title: string; status: string; content_html: string }[]> {
  const result = await client.query<{ title: string; status: string; content_html: string }>(
    'select title, status, content_html from blog_posts where slug = $1',
    [DEMO_BLOG_POST.slug],
  );
  return result.rows;
}

describe('ensureDemoBlogPost', () => {
  beforeAll(() => client.connect());
  afterAll(() => client.end());
  beforeEach(async () => {
    await client.query('begin');
    await client.query('delete from blog_posts where slug = $1', [DEMO_BLOG_POST.slug]);
  });
  afterEach(() => client.query('rollback'));

  it('publishes the demo post with its paragraphs', async () => {
    const report = emptyReport();

    await ensureDemoBlogPost(client, report, NOW);

    const [post, ...others] = await demoPosts();
    expect(others).toEqual([]);
    expect(post?.status).toBe('PUBLISHED');
    expect(post?.title).toBe(DEMO_BLOG_POST.title);
    expect(post?.content_html.startsWith(`<p>${DEMO_BLOG_POST.paragraphs[0] ?? ''}</p>`)).toBe(
      true,
    );
    expect(report.blogPostsCreated).toEqual([DEMO_BLOG_POST.slug]);
  });

  it('leaves a post with the same slug alone and changes nothing on a second run', async () => {
    await ensureDemoBlogPost(client, emptyReport(), NOW);
    await client.query(`update blog_posts set title = 'Edited by an admin' where slug = $1`, [
      DEMO_BLOG_POST.slug,
    ]);
    const report = emptyReport();

    await ensureDemoBlogPost(client, report, NOW);

    expect((await demoPosts()).map((post) => post.title)).toEqual(['Edited by an admin']);
    expect(report.blogPostsCreated).toEqual([]);
  });
});
