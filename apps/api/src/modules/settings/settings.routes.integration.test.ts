import {
  dataOf,
  ErrorBodySchema,
  PublicSettingsSchema,
  SETTINGS_DEFAULTS,
  SETTINGS_GROUP_KEYS,
  SettingsGroupSchema,
  ValidationIssueSchema,
} from '@zappyo/validation';
import { seedSettings } from '@zappyo/database/seed';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const GroupBody = dataOf(SettingsGroupSchema);
const GroupList = dataOf(z.array(SettingsGroupSchema));
const PublicBody = dataOf(PublicSettingsSchema);
const ValidationDetails = z.array(ValidationIssueSchema);

/** The public route the maintenance tests probe: no visitor routes exist yet in Phase 1. */
const VISITOR_PROBE = '/v1/maintenance-probe';

// The file shares one database: every test starts from the seeded defaults and an empty cache.
beforeEach(async () => {
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  await redis.flush();
});

async function settingsApp(): Promise<TestApp> {
  const built = await buildTestApp({ database: database.client, redis });
  built.app.get(VISITOR_PROBE, () => ({ data: { ok: true } }));
  built.app.get('/v1/admin/maintenance-probe', { config: { permission: 'authenticated' } }, () => ({
    data: { ok: true },
  }));
  return built;
}

function settingsAdmin(): Promise<SignedInAdmin> {
  return loginAsAdmin(database.client, { permissions: ['settings.manage'] });
}

async function readGroup(testApp: TestApp, actor: SignedInAdmin, group: string) {
  const response = await testApp.app.inject({
    url: `/v1/admin/settings/${group}`,
    cookies: actor.cookies,
  });
  expect(response.statusCode).toBe(200);
  return GroupBody.parse(response.json()).data;
}

function save(
  testApp: TestApp,
  actor: SignedInAdmin,
  group: string,
  payload: { values: Record<string, unknown>; updatedAt: string | null; secrets?: object },
) {
  return testApp.app.inject({
    method: 'PUT',
    url: `/v1/admin/settings/${group}`,
    cookies: actor.cookies,
    headers: actor.writeHeaders,
    payload,
  });
}

async function publicSettings(testApp: TestApp) {
  const response = await testApp.app.inject({ url: '/v1/settings' });
  expect(response.statusCode).toBe(200);
  return { response, settings: PublicBody.parse(response.json()).data };
}

describe('admin settings', () => {
  it('lists every group with its seeded defaults and no secrets', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const response = await testApp.app.inject({
      url: '/v1/admin/settings',
      cookies: actor.cookies,
    });
    const groups = GroupList.parse(response.json()).data;
    expect(groups.map((group) => group.group)).toEqual([...SETTINGS_GROUP_KEYS]);
    const defaults: Record<string, unknown> = SETTINGS_DEFAULTS;
    for (const group of groups) {
      expect(group.values).toEqual(defaults[group.group]);
      expect(group.secrets).toEqual({});
      expect(group.updatedAt).not.toBeNull();
    }
    await testApp.close();
  });

  it('reads a group that was never saved as its defaults, and can save it', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    await database.client.siteSetting.delete({ where: { groupKey: 'general' } });

    const unsaved = await readGroup(testApp, actor, 'general');
    expect(unsaved).toMatchObject({ values: SETTINGS_DEFAULTS.general, updatedAt: null });

    const response = await save(testApp, actor, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, siteName: 'Zappyo Arcade' },
      updatedAt: null,
    });
    expect(response.statusCode).toBe(200);
    const row = await database.client.siteSetting.findUniqueOrThrow({
      where: { groupKey: 'general' },
    });
    expect(row).toMatchObject({ updatedByAdminId: actor.adminUserId, secretValueEncrypted: null });
    await testApp.close();
  });

  it('saves a valid group, trimming text, and records who saved it', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const before = await readGroup(testApp, actor, 'general');

    const response = await save(testApp, actor, 'general', {
      values: { siteName: '  Zappyo Games  ', tagline: 'Play now.', defaultTheme: 'light' },
      updatedAt: before.updatedAt,
    });

    expect(response.statusCode).toBe(200);
    const saved = GroupBody.parse(response.json()).data;
    // A save without the accent, from a screen built before it, stores the default.
    expect(saved.values).toEqual({
      siteName: 'Zappyo Games',
      tagline: 'Play now.',
      defaultTheme: 'light',
      accent: 'purple',
    });
    expect(saved.updatedAt).not.toBe(before.updatedAt);
    expect(await readGroup(testApp, actor, 'general')).toEqual(saved);
    await testApp.close();
  });

  it('refuses invalid values with the field paths, and saves nothing', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const before = await readGroup(testApp, actor, 'maintenance');

    const response = await save(testApp, actor, 'maintenance', {
      values: { isEnabled: 'yes', message: 'x', retryAfterSeconds: 5, extra: true },
      updatedAt: before.updatedAt,
    });

    expect(response.statusCode).toBe(400);
    const { error } = ErrorBodySchema.parse(response.json());
    expect(error.code).toBe('VALIDATION_ERROR');
    const paths = ValidationDetails.parse(error.details).map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining(['values.isEnabled', 'values.retryAfterSeconds', 'values']),
    );
    expect(await readGroup(testApp, actor, 'maintenance')).toEqual(before);
    await testApp.close();
  });

  it('refuses a media key that is not under media/', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const before = await readGroup(testApp, actor, 'branding');
    for (const logoKey of ['uploads/x.png', 'media/../games/x', 'https://evil.test/logo.png']) {
      const response = await save(testApp, actor, 'branding', {
        values: { ...SETTINGS_DEFAULTS.branding, logoKey },
        updatedAt: before.updatedAt,
      });
      expect(response.statusCode).toBe(400);
    }
    await testApp.close();
  });

  it('refuses a secret name the group does not have', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const before = await readGroup(testApp, actor, 'general');
    const response = await save(testApp, actor, 'general', {
      values: SETTINGS_DEFAULTS.general,
      secrets: { apiKey: 'abc' },
      updatedAt: before.updatedAt,
    });
    expect(response.statusCode).toBe(400);
    const { error } = ErrorBodySchema.parse(response.json());
    expect(ValidationDetails.parse(error.details)).toEqual([
      { path: 'secrets.apiKey', message: 'This settings group has no secret with this name.' },
    ]);
    await testApp.close();
  });

  it('refuses a save based on an old read (STALE_UPDATE)', async () => {
    const testApp = await settingsApp();
    const first = await settingsAdmin();
    const second = await settingsAdmin();
    const loaded = await readGroup(testApp, first, 'general');

    const firstSave = await save(testApp, first, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, tagline: 'First.' },
      updatedAt: loaded.updatedAt,
    });
    const secondSave = await save(testApp, second, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, tagline: 'Second.' },
      updatedAt: loaded.updatedAt,
    });
    const neverSaved = await save(testApp, second, 'general', {
      values: SETTINGS_DEFAULTS.general,
      updatedAt: null,
    });

    expect(firstSave.statusCode).toBe(200);
    for (const response of [secondSave, neverSaved]) {
      expect(response.statusCode).toBe(409);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('STALE_UPDATE');
    }
    expect((await readGroup(testApp, first, 'general')).values.tagline).toBe('First.');
    await testApp.close();
  });

  it('audit-logs a save with the values before and after', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const before = await readGroup(testApp, actor, 'general');
    await save(testApp, actor, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, siteName: 'Zappyo Plus' },
      updatedAt: before.updatedAt,
    });

    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'settings.updated', entityId: 'general', adminUserId: actor.adminUserId },
    });
    expect(entry).toMatchObject({ entityType: 'settings', summary: 'Saved the general settings' });
    expect(entry.details).toEqual({
      before: SETTINGS_DEFAULTS.general,
      after: { ...SETTINGS_DEFAULTS.general, siteName: 'Zappyo Plus' },
      encryptedFieldsChanged: [],
    });
    await testApp.close();
  });

  it('answers 400 for a group that does not exist', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const response = await testApp.app.inject({
      url: '/v1/admin/settings/nope',
      cookies: actor.cookies,
    });
    expect(response.statusCode).toBe(400);
    await testApp.close();
  });
});

describe('public settings', () => {
  it('shows only the allowlisted fields, with media URLs built from keys', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const branding = await readGroup(testApp, actor, 'branding');
    await save(testApp, actor, 'branding', {
      values: { logoKey: 'media/brand/logo/original.png', iconKey: null, faviconKey: null },
      updatedAt: branding.updatedAt,
    });

    const { response, settings } = await publicSettings(testApp);

    expect(response.headers['cache-control']).toBe('public, max-age=300');
    expect(response.json()).toEqual({
      data: {
        siteName: SETTINGS_DEFAULTS.general.siteName,
        tagline: SETTINGS_DEFAULTS.general.tagline,
        defaultTheme: SETTINGS_DEFAULTS.general.defaultTheme,
        accent: 'purple',
        branding: {
          logoUrl: 'https://assets.zappyo.test/media/brand/logo/original.png',
          iconUrl: null,
          faviconUrl: null,
        },
        maintenance: SETTINGS_DEFAULTS.maintenance,
        trustedExternalDomains: [],
        registrationOpen: false,
        submissionsOpen: false,
        adSources: { providers: [], consentTool: 'NONE' },
        analyticsCollecting: true,
        googleAnalyticsMeasurementId: null,
        features: { ratings: true, favorites: true, gameReports: true },
      },
    });
    expect(settings.branding.logoUrl).toContain('assets.zappyo.test');
    await testApp.close();
  });

  it('shows the trusted external domains, for the website to allow framing them', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const games = await readGroup(testApp, actor, 'games');
    await save(testApp, actor, 'games', {
      values: {
        ...SETTINGS_DEFAULTS.games,
        trustedExternalDomains: ['gamezop.com', 'example.org'],
      },
      updatedAt: games.updatedAt,
    });

    const { settings } = await publicSettings(testApp);

    expect(settings.trustedExternalDomains).toEqual(['gamezop.com', 'example.org']);
    await testApp.close();
  });

  it('shows whether new player accounts can be created, for the website to show the form', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const registration = await readGroup(testApp, actor, 'registration');
    expect(registration.values).toEqual({ isOpen: false });
    await save(testApp, actor, 'registration', {
      values: { isOpen: true },
      updatedAt: registration.updatedAt,
    });

    const { settings } = await publicSettings(testApp);

    expect(settings.registrationOpen).toBe(true);
    await testApp.close();
  });

  it('shows the accent saved in the general group, at once (P8-BE-16)', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    expect((await publicSettings(testApp)).settings.accent).toBe('purple');
    const general = await readGroup(testApp, actor, 'general');

    const response = await save(testApp, actor, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, accent: 'green' },
      updatedAt: general.updatedAt,
    });

    expect(response.statusCode).toBe(200);
    expect(GroupBody.parse(response.json()).data.values).toMatchObject({ accent: 'green' });
    expect((await publicSettings(testApp)).settings.accent).toBe('green');
    await testApp.close();
  });

  it('refuses an accent that is not one of the five', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    const general = await readGroup(testApp, actor, 'general');

    const response = await save(testApp, actor, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, accent: 'pink' },
      updatedAt: general.updatedAt,
    });

    expect(response.statusCode).toBe(400);
    const details = ValidationDetails.parse(ErrorBodySchema.parse(response.json()).error.details);
    expect(details.map((issue) => issue.path)).toEqual(['values.accent']);
    expect((await readGroup(testApp, actor, 'general')).values).toMatchObject({ accent: 'purple' });
    await testApp.close();
  });

  it('reads a general group stored before the accent existed as purple', async () => {
    const { accent: _added, ...storedBeforeAccent } = {
      ...SETTINGS_DEFAULTS.general,
      siteName: 'Stored before the accent',
    };
    await database.client.siteSetting.update({
      where: { groupKey: 'general' },
      data: { value: storedBeforeAccent },
    });
    const testApp = await settingsApp();
    const actor = await settingsAdmin();

    expect((await readGroup(testApp, actor, 'general')).values).toEqual({
      ...storedBeforeAccent,
      accent: 'purple',
    });
    const { settings } = await publicSettings(testApp);
    expect(settings).toMatchObject({ siteName: 'Stored before the accent', accent: 'purple' });
    await testApp.close();
  });

  it('is cached, and the cache is dropped when a group is saved', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    expect((await publicSettings(testApp)).settings.siteName).toBe('Zappyo');

    // A change behind the API's back is not seen until the cache is dropped.
    await database.client.siteSetting.update({
      where: { groupKey: 'general' },
      data: { value: { ...SETTINGS_DEFAULTS.general, siteName: 'Changed directly' } },
    });
    expect((await publicSettings(testApp)).settings.siteName).toBe('Zappyo');

    const general = await readGroup(testApp, actor, 'general');
    await save(testApp, actor, 'general', {
      values: { ...SETTINGS_DEFAULTS.general, siteName: 'Saved in the panel' },
      updatedAt: general.updatedAt,
    });
    expect((await publicSettings(testApp)).settings.siteName).toBe('Saved in the panel');
    await testApp.close();
  });
});

describe('maintenance mode', () => {
  async function turnOn(testApp: TestApp, actor: SignedInAdmin) {
    const maintenance = await readGroup(testApp, actor, 'maintenance');
    const response = await save(testApp, actor, 'maintenance', {
      values: { isEnabled: true, message: 'Back at noon.', retryAfterSeconds: 900 },
      updatedAt: maintenance.updatedAt,
    });
    expect(response.statusCode).toBe(200);
  }

  it('lets visitor routes through while it is off', async () => {
    const testApp = await settingsApp();
    const response = await testApp.app.inject({ url: VISITOR_PROBE });
    expect(response.statusCode).toBe(200);
    await testApp.close();
  });

  it('answers visitor routes with 503 MAINTENANCE_MODE and Retry-After while it is on', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    await turnOn(testApp, actor);

    const response = await testApp.app.inject({ url: `${VISITOR_PROBE}?page=2` });

    expect(response.statusCode).toBe(503);
    expect(response.headers['retry-after']).toBe('900');
    const { error } = ErrorBodySchema.parse(response.json());
    expect(error).toMatchObject({ code: 'MAINTENANCE_MODE', message: 'Back at noon.' });
    await testApp.close();
  });

  it('keeps the admin API, public settings and health checks working while it is on', async () => {
    const testApp = await settingsApp();
    const actor = await settingsAdmin();
    await turnOn(testApp, actor);

    const admin = await testApp.app.inject({
      url: '/v1/admin/maintenance-probe',
      cookies: actor.cookies,
    });
    const settings = await publicSettings(testApp);
    const live = await testApp.app.inject({ url: '/health/live' });

    expect(admin.statusCode).toBe(200);
    expect(settings.settings.maintenance).toEqual({
      isEnabled: true,
      message: 'Back at noon.',
      retryAfterSeconds: 900,
    });
    expect(live.statusCode).toBe(200);

    // Turning it off from the admin panel opens the visitor routes again.
    const maintenance = await readGroup(testApp, actor, 'maintenance');
    await save(testApp, actor, 'maintenance', {
      values: { ...maintenance.values, isEnabled: false },
      updatedAt: maintenance.updatedAt,
    });
    expect((await testApp.app.inject({ url: VISITOR_PROBE })).statusCode).toBe(200);
    await testApp.close();
  });
});
