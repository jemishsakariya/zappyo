import {
  AdminBrandingSettingsSchema,
  AdminPageSummarySchema,
  DEVELOPER_TERMS_PAGE_SLUG,
  TestEmailQueuedSchema,
  type AdminBrandingSettings,
  type ContentStatus,
  type SaveAdminBrandingSettingsBody,
  type SaveSettingsBody,
  type SendTestEmailBody,
} from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

import {
  AnalyticsSettingsGroupSchema,
  type AnalyticsSettingsGroup,
} from '../lib/analytics-settings';
import { ContactSettingsGroupSchema, type ContactSettingsGroup } from '../lib/contact-settings';
import { EmailSettingsGroupSchema, type EmailSettingsGroup } from '../lib/email-settings';
import { FeaturesSettingsGroupSchema, type FeaturesSettingsGroup } from '../lib/feature-flags';
import { GamesSettingsGroupSchema, type GamesSettingsGroup } from '../lib/games-settings';
import { GeneralSettingsGroupSchema, type GeneralSettingsGroup } from '../lib/general-settings';
import {
  MaintenanceSettingsGroupSchema,
  type MaintenanceSettingsGroup,
} from '../lib/maintenance-settings';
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
import { UploadsSettingsGroupSchema, type UploadsSettingsGroup } from '../lib/uploads-settings';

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

/** `GET /settings/general`: the site name, tagline and default theme (P7-AD-07). */
export function getGeneralSettings(signal?: AbortSignal): Promise<GeneralSettingsGroup> {
  return apiClient.get('/settings/general', GeneralSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/general`: the whole group, from the `updatedAt` the form loaded. */
export function saveGeneralSettings(body: SaveSettingsBody): Promise<GeneralSettingsGroup> {
  return apiClient.send('PUT', '/settings/general', GeneralSettingsGroupSchema, { body });
}

/**
 * `GET /branding/settings`: the logo, icon and favicon as media ids with their images (decision 0026's
 * pattern; the storage keys stay in the API).
 */
export function getBrandingSettings(signal?: AbortSignal): Promise<AdminBrandingSettings> {
  return apiClient.get('/branding/settings', AdminBrandingSettingsSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /branding/settings`: the three media ids, from the `updatedAt` the form loaded. */
export function saveBrandingSettings(
  body: SaveAdminBrandingSettingsBody,
): Promise<AdminBrandingSettings> {
  return apiClient.send('PUT', '/branding/settings', AdminBrandingSettingsSchema, { body });
}

/** `GET /settings/maintenance`: whether maintenance mode is on, its message and retry time. */
export function getMaintenanceSettings(signal?: AbortSignal): Promise<MaintenanceSettingsGroup> {
  return apiClient.get('/settings/maintenance', MaintenanceSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/maintenance`: the whole group, from the `updatedAt` the form loaded. */
export function saveMaintenanceSettings(body: SaveSettingsBody): Promise<MaintenanceSettingsGroup> {
  return apiClient.send('PUT', '/settings/maintenance', MaintenanceSettingsGroupSchema, { body });
}

/** `GET /settings/uploads`: the game build and media upload limits. */
export function getUploadsSettings(signal?: AbortSignal): Promise<UploadsSettingsGroup> {
  return apiClient.get('/settings/uploads', UploadsSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/uploads`: the whole group, from the `updatedAt` the form loaded. */
export function saveUploadsSettings(body: SaveSettingsBody): Promise<UploadsSettingsGroup> {
  return apiClient.send('PUT', '/settings/uploads', UploadsSettingsGroupSchema, { body });
}

/** `GET /settings/analytics`: own analytics on or off, its windows and thresholds (decision 0030). */
export function getAnalyticsSettings(signal?: AbortSignal): Promise<AnalyticsSettingsGroup> {
  return apiClient.get('/settings/analytics', AnalyticsSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/analytics`: the whole group, from the `updatedAt` the form loaded. */
export function saveAnalyticsSettings(body: SaveSettingsBody): Promise<AnalyticsSettingsGroup> {
  return apiClient.send('PUT', '/settings/analytics', AnalyticsSettingsGroupSchema, { body });
}

/** `GET /settings/features`: the feature flags (P7-AD-08). */
export function getFeaturesSettings(signal?: AbortSignal): Promise<FeaturesSettingsGroup> {
  return apiClient.get('/settings/features', FeaturesSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/features`: every flag, from the `updatedAt` the screen loaded. */
export function saveFeaturesSettings(body: SaveSettingsBody): Promise<FeaturesSettingsGroup> {
  return apiClient.send('PUT', '/settings/features', FeaturesSettingsGroupSchema, { body });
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
