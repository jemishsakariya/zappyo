/**
 * P6-BE-15: the `submissions`, `email` and `contact` settings groups, `submissionsOpen` in the public
 * settings (the switch and a published `developer-terms` page), and the test email.
 */
import { seedSettings } from '@zappyo/database/seed';
import {
  AdminPageSchema,
  dataOf,
  ErrorBodySchema,
  PublicSettingsSchema,
  SETTINGS_DEFAULTS,
  SettingsGroupSchema,
  TestEmailQueuedSchema,
  type AdminPage,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ServiceUnavailableError } from '#src/common/errors/index.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const GroupBody = dataOf(SettingsGroupSchema);
const PublicBody = dataOf(PublicSettingsSchema);
const PageBody = dataOf(AdminPageSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  admin = await loginAsAdmin(database.client, {
    permissions: ['settings.manage', 'pages.manage'],
  });
});

beforeEach(async () => {
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  await redis.flush();
  testApp.emails.length = 0;
  testApp.cacheRefreshes.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function send(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function saveGroup(group: string, values: Record<string, unknown>): Promise<void> {
  const read = await send('GET', `/v1/admin/settings/${group}`);
  const { updatedAt } = GroupBody.parse(read.json()).data;
  const response = await send('PUT', `/v1/admin/settings/${group}`, { values, updatedAt });
  expect(response.statusCode, response.body).toBe(200);
}

async function submissionsOpen(): Promise<boolean> {
  const response = await testApp.app.inject({ url: '/v1/settings' });
  expect(response.statusCode).toBe(200);
  return PublicBody.parse(response.json()).data.submissionsOpen;
}

async function pageAction(page: AdminPage, action: 'publish' | 'unpublish'): Promise<AdminPage> {
  const response = await send('POST', `/v1/admin/pages/${page.id}/${action}`, {
    updatedAt: page.updatedAt,
  });
  expect(response.statusCode, response.body).toBe(200);
  return PageBody.parse(response.json()).data;
}

describe('the Phase 6 settings groups', () => {
  it('reads the submissions, email and contact groups as their defaults and saves them', async () => {
    for (const group of ['submissions', 'email', 'contact'] as const) {
      const response = await send('GET', `/v1/admin/settings/${group}`);
      expect(GroupBody.parse(response.json()).data.values).toEqual(SETTINGS_DEFAULTS[group]);
    }

    await saveGroup('email', {
      senderName: 'Zappyo Games',
      replyToAddress: 'help@example.test',
      staffNotificationAddresses: ['staff@example.test'],
    });
    const saved = await send('GET', '/v1/admin/settings/email');
    expect(GroupBody.parse(saved.json()).data.values).toMatchObject({
      staffNotificationAddresses: ['staff@example.test'],
    });
  });

  it('refuses a staff address given twice and contact inquiry keys that repeat', async () => {
    const email = await send('PUT', '/v1/admin/settings/email', {
      values: {
        ...SETTINGS_DEFAULTS.email,
        staffNotificationAddresses: ['staff@example.test', 'staff@example.test'],
      },
      updatedAt: null,
    });
    expect(email.statusCode).toBe(400);

    const [first] = SETTINGS_DEFAULTS.contact.inquiryTypes;
    const contact = await send('PUT', '/v1/admin/settings/contact', {
      values: { inquiryTypes: [first, first] },
      updatedAt: null,
    });
    expect(contact.statusCode).toBe(400);
  });
});

describe('submissionsOpen in the public settings', () => {
  it('is true only while the switch is on and the developer terms are published', async () => {
    // The switch is on by default; the terms page does not exist yet.
    expect(SETTINGS_DEFAULTS.submissions.isOpen).toBe(true);
    expect(await submissionsOpen()).toBe(false);

    await saveGroup('submissions', { ...SETTINGS_DEFAULTS.submissions, isOpen: true });
    // No terms page yet.
    expect(await submissionsOpen()).toBe(false);

    const created = await send('POST', '/v1/admin/pages', {
      title: 'Developer terms',
      slug: 'developer-terms',
      contentHtml: '<p>The terms.</p>',
    });
    expect(created.statusCode, created.body).toBe(201);
    let page = PageBody.parse(created.json()).data;
    expect(await submissionsOpen()).toBe(false);

    // Publishing the terms refreshes `settings`, which drops the cached public settings.
    testApp.cacheRefreshes.length = 0;
    page = await pageAction(page, 'publish');
    expect(testApp.cacheRefreshes.flat()).toContain('settings');
    expect(await submissionsOpen()).toBe(true);

    page = await pageAction(page, 'unpublish');
    expect(await submissionsOpen()).toBe(false);

    await pageAction(page, 'publish');
    expect(await submissionsOpen()).toBe(true);
    await saveGroup('submissions', { ...SETTINGS_DEFAULTS.submissions, isOpen: false });
    expect(await submissionsOpen()).toBe(false);
  });
});

describe('POST /v1/admin/settings/email/test', () => {
  it('queues the test email to the admin, from the saved sender name and reply-to address', async () => {
    await saveGroup('email', {
      senderName: 'Zappyo Games',
      replyToAddress: 'help@example.test',
      staffNotificationAddresses: [],
    });

    const response = await send('POST', '/v1/admin/settings/email/test', {});

    expect(response.statusCode, response.body).toBe(202);
    expect(dataOf(TestEmailQueuedSchema).parse(response.json()).data).toEqual({ queued: true });
    expect(testApp.emails).toHaveLength(1);
    const [email] = testApp.emails;
    expect(email).toMatchObject({
      template: 'email-settings-test',
      to: admin.email,
      fromName: 'Zappyo Games',
      replyTo: 'help@example.test',
    });
    expect(email?.dedupeKey).toMatch(/^email-settings-test:[0-9a-f-]{36}$/);
    if (email?.template === 'email-settings-test') {
      expect(email.variables.settingsUrl).toMatch(/\/system\/settings\/email$/);
    }
  });

  it('sends to the given address, a new email on every click, without a reply-to when none is set', async () => {
    await send('POST', '/v1/admin/settings/email/test', { to: 'owner@example.test' });
    await send('POST', '/v1/admin/settings/email/test', { to: 'owner@example.test' });

    expect(testApp.emails.map((email) => email.to)).toEqual([
      'owner@example.test',
      'owner@example.test',
    ]);
    expect(new Set(testApp.emails.map((email) => email.dedupeKey)).size).toBe(2);
    expect(testApp.emails[0]).not.toHaveProperty('replyTo');
    expect(testApp.emails[0]?.fromName).toBe(SETTINGS_DEFAULTS.email.senderName);
  });

  it('refuses an address that is not valid', async () => {
    const response = await send('POST', '/v1/admin/settings/email/test', { to: 'not an address' });
    expect(response.statusCode).toBe(400);
    expect(testApp.emails).toHaveLength(0);
  });

  it('needs settings.manage', async () => {
    const editor = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    const response = await send('POST', '/v1/admin/settings/email/test', {}, editor);
    expect(response.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('FORBIDDEN');
    expect(testApp.emails).toHaveLength(0);
  });

  it('answers 503 when the email cannot be queued, so the admin can try again', async () => {
    const failing = await buildTestApp({
      database: database.client,
      redis,
      emailOutbox: {
        send: () =>
          Promise.reject(new ServiceUnavailableError('SERVICE_UNAVAILABLE', 'Queue down.')),
      },
    });
    const response = await failing.app.inject({
      method: 'POST',
      url: '/v1/admin/settings/email/test',
      cookies: admin.cookies,
      headers: admin.writeHeaders,
      payload: {},
    });
    expect(response.statusCode).toBe(503);
    await failing.close();
  });
});
