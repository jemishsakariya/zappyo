import {
  AdminPageSummarySchema,
  DEVELOPER_TERMS_PAGE_SLUG,
  TestEmailQueuedSchema,
  type ContentStatus,
  type SaveSettingsBody,
  type SendTestEmailBody,
} from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

import { ContactSettingsGroupSchema, type ContactSettingsGroup } from '../lib/contact-settings';
import { EmailSettingsGroupSchema, type EmailSettingsGroup } from '../lib/email-settings';

import { GamesSettingsGroupSchema, type GamesSettingsGroup } from '../lib/games-settings';
import {
  PlayerSettingsGroupSchema,
  RegistrationSettingsGroupSchema,
  type PlayerSettingsGroup,
  type RegistrationSettingsGroup,
} from '../lib/player-settings';
import {
  SubmissionsSettingsGroupSchema,
  type SubmissionsSettingsGroup,
} from '../lib/submission-settings';

/*
 * Plain calls to the settings routes (kyp/backend/api-design.md, settings). No React here: the hooks that
 * cache them are in settings.queries.ts. Every route needs `settings.manage`. The `games` group has no
 * secrets, so its answer holds every value.
 */

/** `GET /settings/games`: the trusted external domains and the build retention. */
export function getGamesSettings(signal?: AbortSignal): Promise<GamesSettingsGroup> {
  return apiClient.get('/settings/games', GamesSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PUT /settings/games`: replaces the whole group, from the `updatedAt` the form loaded (`409
 * STALE_UPDATE` when someone saved in between).
 */
export function saveGamesSettings(body: SaveSettingsBody): Promise<GamesSettingsGroup> {
  return apiClient.send('PUT', '/settings/games', GamesSettingsGroupSchema, { body });
}

/** `GET /settings/registration`: whether visitors can create player accounts (P3-AD-10). */
export function getRegistrationSettings(signal?: AbortSignal): Promise<RegistrationSettingsGroup> {
  return apiClient.get('/settings/registration', RegistrationSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/registration`: the whole group, from the `updatedAt` the form loaded. */
export function saveRegistrationSettings(
  body: SaveSettingsBody,
): Promise<RegistrationSettingsGroup> {
  return apiClient.send('PUT', '/settings/registration', RegistrationSettingsGroupSchema, { body });
}

/** `GET /settings/player`: the rating minimum and the largest saved progress (P3-AD-10). */
export function getPlayerSettings(signal?: AbortSignal): Promise<PlayerSettingsGroup> {
  return apiClient.get('/settings/player', PlayerSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/player`: the whole group, from the `updatedAt` the form loaded. */
export function savePlayerSettings(body: SaveSettingsBody): Promise<PlayerSettingsGroup> {
  return apiClient.send('PUT', '/settings/player', PlayerSettingsGroupSchema, { body });
}

/** `GET /settings/submissions`: whether developers can send games, and the limits (P6-AD-10). */
export function getSubmissionsSettings(signal?: AbortSignal): Promise<SubmissionsSettingsGroup> {
  return apiClient.get('/settings/submissions', SubmissionsSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/submissions`: the whole group, from the `updatedAt` the form loaded. */
export function saveSubmissionsSettings(body: SaveSettingsBody): Promise<SubmissionsSettingsGroup> {
  return apiClient.send('PUT', '/settings/submissions', SubmissionsSettingsGroupSchema, { body });
}

/** `GET /settings/email`: the sender name, Reply-To and the staff addresses (P6-AD-10). */
export function getEmailSettings(signal?: AbortSignal): Promise<EmailSettingsGroup> {
  return apiClient.get('/settings/email', EmailSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/email`: the whole group, from the `updatedAt` the form loaded. */
export function saveEmailSettings(body: SaveSettingsBody): Promise<EmailSettingsGroup> {
  return apiClient.send('PUT', '/settings/email', EmailSettingsGroupSchema, { body });
}

/**
 * `POST /settings/email/test` (`202`): queues a test email from the saved settings, to `to` or to the
 * admin's own address.
 */
export async function sendTestEmail(body: SendTestEmailBody): Promise<void> {
  await apiClient.send('POST', '/settings/email/test', TestEmailQueuedSchema, { body });
}

/** `GET /settings/contact`: the contact form's inquiry types (P6-AD-10). */
export function getContactSettings(signal?: AbortSignal): Promise<ContactSettingsGroup> {
  return apiClient.get('/settings/contact', ContactSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/contact`: the whole group, from the `updatedAt` the form loaded. */
export function saveContactSettings(body: SaveSettingsBody): Promise<ContactSettingsGroup> {
  return apiClient.send('PUT', '/settings/contact', ContactSettingsGroupSchema, { body });
}

/** The developer terms page, when it exists: submissions open only while it is published. */
export type DeveloperTermsPage = { id: string; status: ContentStatus };

/** Finds the `developer-terms` page with `GET /pages` (needs `pages.manage`). */
export async function getDeveloperTermsPage(
  signal?: AbortSignal,
): Promise<DeveloperTermsPage | null> {
  const found = await apiClient.list('/pages', AdminPageSummarySchema, {
    query: { q: DEVELOPER_TERMS_PAGE_SLUG, pageSize: 24 },
    ...(signal === undefined ? {} : { signal }),
  });
  const page = found.data.find((item) => item.slug === DEVELOPER_TERMS_PAGE_SLUG);
  return page === undefined ? null : { id: page.id, status: page.status };
}
