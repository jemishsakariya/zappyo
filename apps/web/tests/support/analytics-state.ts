/**
 * Test helpers for our own analytics (P7-FE-01 to P7-FE-06). `captureAnalytics` answers the browser's
 * `POST /api/v1/analytics/events` itself (`202`, as the API does) and keeps every batch, checked with the
 * shared schema, so the tests read exactly what the page sent without the API storing anything. The
 * settings helpers write the `analytics` and `features` groups straight to PostgreSQL, as an admin save
 * does, and put them back afterwards.
 */
import {
  AnalyticsEventBatchBodySchema,
  BrowserAnalyticsEventSchema,
  type AnalyticsEventBatchBody,
  type BrowserAnalyticsEvent,
} from '@zappyo/validation';
import type { APIRequestContext, Page } from '@playwright/test';

import { dropCachedPublicSettings } from './backend-state';
import { refreshCaches } from './cache-refresh';
import { withClient } from './database';
import { uuidV7 } from './game-state';
import { waitForPolicyToFollowSettings } from './policy-state';

/** The batches and events one page sent, in the order they arrived. */
export type CapturedAnalytics = {
  readonly bodies: AnalyticsEventBatchBody[];
  readonly events: BrowserAnalyticsEvent[];
};

/** Answers the page's analytics batches with `202` and keeps them. A batch the schema refuses fails the test. */
export async function captureAnalytics(page: Page): Promise<CapturedAnalytics> {
  const captured: CapturedAnalytics = { bodies: [], events: [] };
  await page.route('**/api/v1/analytics/events', async (route) => {
    const body = AnalyticsEventBatchBodySchema.parse(route.request().postDataJSON());
    captured.bodies.push(body);
    for (const event of body.events) {
      captured.events.push(BrowserAnalyticsEventSchema.parse(event));
    }
    await route.fulfill({ status: 202, body: '' });
  });
  return captured;
}

/** The names of the events, in order. */
export function namesOf(events: readonly BrowserAnalyticsEvent[]): string[] {
  return events.map((event) => event.name);
}

/** The page views, as `path pageType`. */
export function pageViewsOf(events: readonly BrowserAnalyticsEvent[]): string[] {
  return events.flatMap((event) =>
    event.name === 'page_view' ? [`${event.properties.path} ${event.properties.pageType}`] : [],
  );
}

/** The settings groups these helpers change. */
const GROUPS = ['analytics', 'features'] as const;
type Group = (typeof GROUPS)[number];

/** Each group's stored value as text, or `null` when no admin ever saved it (its defaults apply). */
export type AnalyticsSettingsSnapshot = Record<Group, string | null>;

export async function snapshotAnalyticsSettings(): Promise<AnalyticsSettingsSnapshot> {
  return withClient(async (client) => {
    const rows = await client.query<{ group_key: string; value: string }>(
      `select group_key, value::text as value from site_settings where group_key = any($1::text[])`,
      [GROUPS],
    );
    const valueOf = (group: Group): string | null =>
      rows.rows.find((row) => row.group_key === group)?.value ?? null;
    return { analytics: valueOf('analytics'), features: valueOf('features') };
  });
}

/** Stores some values of a group on top of what is stored, as an admin save does (the rest keep their defaults). */
export async function storeSettings(group: Group, values: Record<string, unknown>): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `insert into site_settings (id, group_key, value, updated_at) values ($1, $2, $3::jsonb, now())
       on conflict (group_key) do update set value = site_settings.value || excluded.value, updated_at = now()`,
      [uuidV7(), group, JSON.stringify(values)],
    );
  });
}

/** Puts the groups back as they were: the stored value, or no row at all. */
export async function restoreAnalyticsSettings(snapshot: AnalyticsSettingsSnapshot): Promise<void> {
  await withClient(async (client) => {
    for (const group of GROUPS) {
      const value = snapshot[group];
      if (value === null) {
        await client.query(`delete from site_settings where group_key = $1`, [group]);
      } else {
        await client.query(
          `update site_settings set value = $2::jsonb, updated_at = now() where group_key = $1`,
          [group, value],
        );
      }
    }
  });
}

/** Makes the public settings stale everywhere, as the API does after a settings save. */
export async function refreshSettings(request: APIRequestContext): Promise<void> {
  await dropCachedPublicSettings();
  await refreshCaches(request, ['settings']);
  await waitForPolicyToFollowSettings(request);
}
