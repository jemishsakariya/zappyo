/**
 * Test helpers that open and close developer submissions (decision 0028 section 3), as an admin saving the
 * `submissions` settings or publishing the `developer-terms` page does: rows written straight to
 * PostgreSQL, the API's cached public settings dropped and the website's `settings` tag refreshed.
 * Submissions are open only when `submissions.isOpen` is on and `developer-terms` is published.
 */
import type { APIRequestContext } from '@playwright/test';

import { dropCachedPublicSettings } from './backend-state';
import { revalidateWebsiteTags } from './cache-refresh';
import { withClient } from './database';

const TERMS_SLUG = 'developer-terms';

type SavedTermsPage = { id: string; status: string; published_at: Date | null };

/** The stored `submissions` group and `developer-terms` page, to put back after a test. */
export type SavedSubmissions = {
  /** The stored group as JSON text; `null` when it was never saved (the defaults apply). */
  settings: string | null;
  /** The page as it was; `null` when there was none (the helpers then add one). */
  termsPage: SavedTermsPage | null;
};

async function refreshSettings(request: APIRequestContext): Promise<void> {
  await dropCachedPublicSettings();
  await revalidateWebsiteTags(request, ['settings']);
}

/** Reads what `openSubmissions` and `closeSubmissions` change. */
export async function saveSubmissions(): Promise<SavedSubmissions> {
  return withClient(async (client) => {
    const settings = await client.query<{ value: string }>(
      `select value::text as value from site_settings where group_key = 'submissions'`,
    );
    const page = await client.query<SavedTermsPage>(
      `select id, status::text as status, published_at from content_pages
       where slug = $1 and deleted_at is null`,
      [TERMS_SLUG],
    );
    return { settings: settings.rows[0]?.value ?? null, termsPage: page.rows[0] ?? null };
  });
}

/** Values of the `submissions` group a test changes (decision 0028 section 3). */
export type SubmissionSettings = {
  isOpen?: boolean;
  maxZipSizeMb?: number;
  maxImageSizeMb?: number;
  maxScreenshots?: number;
};

/** Stores these `submissions` values, keeping the group's others. */
async function storeSettings(values: SubmissionSettings): Promise<void> {
  await withClient((client) =>
    client.query(
      `insert into site_settings (id, group_key, value, updated_at)
       values (gen_random_uuid(), 'submissions', $1::jsonb, now())
       on conflict (group_key) do update set value = site_settings.value || $1::jsonb, updated_at = now()`,
      [JSON.stringify(values)],
    ),
  );
}

async function storeIsOpen(isOpen: boolean): Promise<void> {
  await storeSettings({ isOpen });
}

/** Changes the file limits as an admin saving the `submissions` settings does. */
export async function storeSubmissionLimits(
  request: APIRequestContext,
  limits: Omit<SubmissionSettings, 'isOpen'>,
): Promise<void> {
  await storeSettings(limits);
  await refreshSettings(request);
}

/** Publishes `developer-terms`, adding a short page when there is none. */
async function publishTerms(): Promise<void> {
  await withClient(async (client) => {
    const updated = await client.query(
      `update content_pages set status = 'PUBLISHED', published_at = coalesce(published_at, now()),
         updated_at = now()
       where slug = $1 and deleted_at is null`,
      [TERMS_SLUG],
    );
    if (updated.rowCount === 0) {
      await client.query(
        `insert into content_pages (id, slug, title, content_html, status, is_indexable, published_at, updated_at)
         values (uuidv7(), $1, 'Developer terms', '<p>The terms for developers who send us games.</p>',
           'PUBLISHED', true, now(), now())`,
        [TERMS_SLUG],
      );
    }
  });
}

/** Opens submissions: the setting on and the terms page published. */
export async function openSubmissions(request: APIRequestContext): Promise<void> {
  await storeIsOpen(true);
  await publishTerms();
  await refreshSettings(request);
}

/**
 * Closes submissions in one of the two ways an admin can: the setting turned off, or the terms page
 * taken back to a draft.
 */
export async function closeSubmissions(
  request: APIRequestContext,
  how: 'setting' | 'terms',
): Promise<void> {
  if (how === 'setting') {
    await storeIsOpen(false);
  } else {
    await withClient((client) =>
      client.query(
        `update content_pages set status = 'DRAFT', updated_at = now()
         where slug = $1 and deleted_at is null`,
        [TERMS_SLUG],
      ),
    );
  }
  await refreshSettings(request);
}

/** Puts back the group and the page `saveSubmissions` read. */
export async function restoreSubmissions(
  request: APIRequestContext,
  saved: SavedSubmissions,
): Promise<void> {
  await withClient(async (client) => {
    if (saved.settings === null) {
      await client.query(`delete from site_settings where group_key = 'submissions'`);
    } else {
      await client.query(
        `update site_settings set value = $1::jsonb, updated_at = now() where group_key = 'submissions'`,
        [saved.settings],
      );
    }
    if (saved.termsPage === null) {
      await client.query(`delete from content_pages where slug = $1 and deleted_at is null`, [
        TERMS_SLUG,
      ]);
    } else {
      await client.query(
        `update content_pages set status = $2::content_status, published_at = $3, updated_at = now()
         where id = $1`,
        [saved.termsPage.id, saved.termsPage.status, saved.termsPage.published_at],
      );
    }
  });
  await refreshSettings(request);
}
