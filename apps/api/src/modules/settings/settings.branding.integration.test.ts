/**
 * The admin branding settings against a real database (P7-AD-07's API route, decision 0026's pattern):
 * `settings.manage` only; the logo, icon and favicon chosen by media id and stored as their main variant
 * key in the `branding` group; a missing, deleted, non-image or unprocessed image refused on its field; the
 * stale check; the audit entry; and the public `GET /v1/settings` showing the new URLs at once.
 */
import { randomBytes } from 'node:crypto';

import { seedSettings } from '@zappyo/database/seed';
import {
  AdminBrandingSettingsSchema,
  dataOf,
  ErrorBodySchema,
  PublicSettingsSchema,
  ValidationIssueSchema,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const BrandingBody = dataOf(AdminBrandingSettingsSchema);
const PublicBody = dataOf(PublicSettingsSchema);
const ValidationDetails = z.array(ValidationIssueSchema);
const URL_PATH = '/v1/admin/branding/settings';
const MISSING_ID = '0193e1c4-0000-7000-8000-00000000b4a1';
const NO_IMAGES = { logoMediaId: null, iconMediaId: null, faviconMediaId: null };

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { permissions: ['settings.manage'] });
});

// Every test starts from the seeded defaults, an empty cache and no recorded cache refreshes.
beforeEach(async () => {
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  await redis.flush();
  testApp.cacheRefreshes.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(method: 'GET' | 'PUT', payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url: URL_PATH,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function readBranding(as = admin) {
  const response = await send('GET', undefined, as);
  expect(response.statusCode, response.body).toBe(200);
  return BrandingBody.parse(response.json()).data;
}

async function publicBranding() {
  const response = await testApp.app.inject({ url: '/v1/settings' });
  expect(response.statusCode).toBe(200);
  return PublicBody.parse(response.json()).data.branding;
}

/** Audit entries of the branding group. They stay between tests (only the settings are reset). */
function brandingAuditCount(): Promise<number> {
  return database.client.auditLog.count({
    where: { entityType: 'settings', entityId: 'branding' },
  });
}

function refusedFields(response: Awaited<ReturnType<typeof send>>): string[] {
  expect(response.statusCode, response.body).toBe(400);
  const { error } = ErrorBodySchema.parse(response.json());
  expect(error.code).toBe('VALIDATION_ERROR');
  return ValidationDetails.parse(error.details)
    .map((issue) => issue.path)
    .sort();
}

/** A processed library image with a small WebP, its widest WebP and an AVIF variant. */
async function imageAsset(
  overrides: { kind?: 'IMAGE' | 'VIDEO'; status?: 'READY' | 'PROCESSING'; deleted?: boolean } = {},
) {
  const prefix = `media/2026/12/${unique()}/`;
  const ready = (overrides.status ?? 'READY') === 'READY';
  return database.client.mediaAsset.create({
    data: {
      kind: overrides.kind ?? 'IMAGE',
      status: overrides.status ?? 'READY',
      storagePrefix: prefix,
      originalFileName: 'logo.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '',
      width: 512,
      height: 512,
      altText: 'Zappyo',
      variants: ready
        ? [
            { format: 'webp', width: 256, height: 256, sizeBytes: 50, key: `${prefix}w256.webp` },
            { format: 'webp', width: 512, height: 512, sizeBytes: 90, key: `${prefix}w512.webp` },
            { format: 'avif', width: 512, height: 512, sizeBytes: 80, key: `${prefix}w512.avif` },
          ]
        : [],
      ...(overrides.deleted === true ? { deletedAt: new Date() } : {}),
    },
  });
}

describe('GET and PUT /v1/admin/branding/settings', () => {
  it('need settings.manage', async () => {
    const auditBefore = await brandingAuditCount();
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const forbidden = await send('GET', undefined, seoManager);
    expect(forbidden.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(forbidden.json()).error.code).toBe('FORBIDDEN');
    const refused = await send('PUT', { values: NO_IMAGES, updatedAt: null }, seoManager);
    expect(refused.statusCode).toBe(403);
    expect(await brandingAuditCount()).toBe(auditBefore);

    const anonymous = await testApp.app.inject({ url: URL_PATH });
    expect(anonymous.statusCode).toBe(401);
  });

  it('read the seeded group as no images', async () => {
    const branding = await readBranding();
    expect(branding).toEqual({
      values: NO_IMAGES,
      logo: null,
      icon: null,
      favicon: null,
      updatedAt: branding.updatedAt,
    });
  });

  it('save the images by media id, store their widest WebP key and show them on the public site', async () => {
    // The public settings are read (and cached) before the save: the save must clear them.
    expect(await publicBranding()).toEqual({ logoUrl: null, iconUrl: null, faviconUrl: null });
    const [logo, icon, favicon] = [await imageAsset(), await imageAsset(), await imageAsset()];
    const current = await readBranding();

    const response = await send('PUT', {
      values: { logoMediaId: logo.id, iconMediaId: icon.id, faviconMediaId: favicon.id },
      updatedAt: current.updatedAt,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.body).not.toContain('Key');
    const saved = BrandingBody.parse(response.json()).data;
    expect(saved.values).toEqual({
      logoMediaId: logo.id,
      iconMediaId: icon.id,
      faviconMediaId: favicon.id,
    });
    expect(saved.logo).toMatchObject({ id: logo.id, width: 512, altText: 'Zappyo' });
    expect(saved.logo?.url).toMatch(new RegExp(`${logo.storagePrefix}w512\\.webp$`));
    expect(saved.icon?.id).toBe(icon.id);
    expect(saved.favicon?.id).toBe(favicon.id);
    expect(saved.updatedAt).not.toBe(current.updatedAt);

    const stored = await database.client.siteSetting.findUniqueOrThrow({
      where: { groupKey: 'branding' },
    });
    expect(stored.value).toEqual({
      logoKey: `${logo.storagePrefix}w512.webp`,
      iconKey: `${icon.storagePrefix}w512.webp`,
      faviconKey: `${favicon.storagePrefix}w512.webp`,
    });

    const audit = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'settings.updated', entityId: 'branding', adminUserId: admin.adminUserId },
    });
    expect(audit.details).toMatchObject({
      before: { logoKey: null },
      after: { logoKey: `${logo.storagePrefix}w512.webp` },
    });
    expect(testApp.cacheRefreshes).toEqual([['settings']]);

    const publicNow = await publicBranding();
    expect(publicNow.logoUrl).toMatch(new RegExp(`${logo.storagePrefix}w512\\.webp$`));
    expect(publicNow.iconUrl).toMatch(new RegExp(`${icon.storagePrefix}w512\\.webp$`));
    expect(publicNow.faviconUrl).toMatch(new RegExp(`${favicon.storagePrefix}w512\\.webp$`));

    // Read back the same, and cleared again by saving no images.
    expect(await readBranding()).toEqual(saved);
    const cleared = await send('PUT', { values: NO_IMAGES, updatedAt: saved.updatedAt });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(await publicBranding()).toEqual({ logoUrl: null, iconUrl: null, faviconUrl: null });
  });

  it('refuse a missing, deleted, non-image or unprocessed image on its own field and store nothing', async () => {
    const current = await readBranding();
    const auditBefore = await brandingAuditCount();
    const deleted = await imageAsset({ deleted: true });
    const video = await imageAsset({ kind: 'VIDEO' });
    const unprocessed = await imageAsset({ status: 'PROCESSING' });

    for (const [field, mediaId] of [
      ['logoMediaId', MISSING_ID],
      ['iconMediaId', deleted.id],
      ['faviconMediaId', video.id],
      ['logoMediaId', unprocessed.id],
    ] as const) {
      const response = await send('PUT', {
        values: { ...NO_IMAGES, [field]: mediaId },
        updatedAt: current.updatedAt,
      });
      expect(refusedFields(response)).toEqual([`values.${field}`]);
    }

    // Every unusable image is named at once.
    const all = await send('PUT', {
      values: { logoMediaId: MISSING_ID, iconMediaId: deleted.id, faviconMediaId: unprocessed.id },
      updatedAt: current.updatedAt,
    });
    expect(refusedFields(all)).toEqual([
      'values.faviconMediaId',
      'values.iconMediaId',
      'values.logoMediaId',
    ]);

    // A value that is not an id at all is refused by the body schema.
    const notAnId = await send('PUT', {
      values: { ...NO_IMAGES, logoMediaId: 'media/2026/12/a/w512.webp' },
      updatedAt: current.updatedAt,
    });
    expect(notAnId.statusCode).toBe(400);

    expect((await readBranding()).updatedAt).toBe(current.updatedAt);
    expect(await brandingAuditCount()).toBe(auditBefore);
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it('refuse a save from an older version with STALE_UPDATE', async () => {
    const current = await readBranding();
    const logo = await imageAsset();
    const first = await send('PUT', {
      values: { ...NO_IMAGES, logoMediaId: logo.id },
      updatedAt: current.updatedAt,
    });
    expect(first.statusCode, first.body).toBe(200);

    const stale = await send('PUT', { values: NO_IMAGES, updatedAt: current.updatedAt });
    expect(stale.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(stale.json()).error.code).toBe('STALE_UPDATE');
    expect((await readBranding()).values.logoMediaId).toBe(logo.id);
  });

  it('read an image deleted after the save as no image', async () => {
    const current = await readBranding();
    const logo = await imageAsset();
    const saved = await send('PUT', {
      values: { ...NO_IMAGES, logoMediaId: logo.id },
      updatedAt: current.updatedAt,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    await database.client.mediaAsset.update({
      where: { id: logo.id },
      data: { deletedAt: new Date() },
    });

    const branding = await readBranding();
    expect(branding.values.logoMediaId).toBeNull();
    expect(branding.logo).toBeNull();
  });
});
