/**
 * P6-BE-13: the contact form and the contact inbox against a real database and Redis: the inquiry types
 * from settings, the bot check, the Idempotency-Key, the rate limit, the staff email, and the notes and
 * status history.
 */
import { randomUUID } from 'node:crypto';

import {
  AdminContactSubmissionListItemSchema,
  AdminContactSubmissionSchema,
  ContactConfigSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SETTINGS_DEFAULTS,
  SUPER_ADMIN_ROLE_KEY,
  ValidationIssueSchema,
  type AdminContactSubmission,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BOT_CHECK_TEST_TOKEN } from '#src/common/bot-check/index.js';
import { createIpHasher } from '#src/common/crypto/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { ServiceUnavailableError } from '#src/common/errors/index.js';
import { IDEMPOTENCY_REPLAYED_HEADER } from '#src/common/http/idempotency.js';
import { recipientHash } from '#src/common/email/index.js';
import { buildTestApp, TEST_HASH_KEY, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { WEB_ORIGIN_HEADER } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const STAFF = 'staff.inbox@example.test';
const MISSING_ID = '0193e1c4-0000-7000-8000-000000000000';
/** Many messages from one test address: the bucket itself is tested on its own app. */
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  contact: { limit: 10_000, windowSeconds: 3_600, failClosed: true },
};
const DetailBody = dataOf(AdminContactSubmissionSchema);
const ListBody = listOf(AdminContactSubmissionListItemSchema);
const SettingsGroupBody = dataOf(
  z.object({ updatedAt: z.string().nullable(), values: z.record(z.string(), z.unknown()) }),
);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  const current = await testApp.app.inject({
    url: '/v1/admin/settings/email',
    cookies: admin.cookies,
  });
  const { updatedAt, values } = SettingsGroupBody.parse(current.json()).data;
  const saved = await testApp.app.inject({
    method: 'PUT',
    url: '/v1/admin/settings/email',
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    payload: { values: { ...values, staffNotificationAddresses: [STAFF] }, updatedAt },
  });
  expect(saved.statusCode, saved.body).toBe(200);
});

beforeEach(() => {
  testApp.emails.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function message(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Ana <b>Visitor</b>',
    email: 'ana.visitor@example.test',
    subject: 'A question about ads',
    message: 'Can I advertise my game on Zappyo?',
    inquiryType: 'ADVERTISING',
    botCheckToken: BOT_CHECK_TEST_TOKEN,
    ...overrides,
  };
}

function send(payload: object, key: string | null = randomUUID(), app = testApp) {
  return app.app.inject({
    method: 'POST',
    url: '/v1/contact',
    headers: {
      ...WEB_ORIGIN_HEADER,
      'user-agent': 'ContactTest/1.0',
      ...(key === null ? {} : { 'idempotency-key': key }),
    },
    payload,
  });
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function sentId(subject: string): Promise<string> {
  const row = await database.client.contactSubmission.findFirstOrThrow({ where: { subject } });
  return row.id;
}

function admin_(method: 'GET' | 'PATCH', url: string, payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function detail(id: string): Promise<AdminContactSubmission> {
  const response = await admin_('GET', `/v1/admin/contact-submissions/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return DetailBody.parse(response.json()).data;
}

describe('GET /v1/contact/config', () => {
  it('lists the inquiry types of the contact settings, in order', async () => {
    const response = await testApp.app.inject({ url: '/v1/contact/config' });
    expect(response.statusCode).toBe(200);
    expect(dataOf(ContactConfigSchema).parse(response.json()).data).toEqual({
      inquiryTypes: SETTINGS_DEFAULTS.contact.inquiryTypes,
    });
  });
});

describe('POST /v1/contact', () => {
  it('stores the message with a hashed IP and tells every staff address, replying to the visitor', async () => {
    const subject = `Ads ${randomUUID()}`;
    const response = await send(message({ subject }));
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({ data: { sent: true } });

    const row = await database.client.contactSubmission.findFirstOrThrow({ where: { subject } });
    expect(row).toMatchObject({
      name: 'Ana <b>Visitor</b>',
      inquiryType: 'ADVERTISING',
      status: 'NEW',
      priority: 'NORMAL',
      userAgent: 'ContactTest/1.0',
    });
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ipHash).not.toContain('127.0.0.1');
    // Keyed with HASH_KEY, not ENCRYPTION_KEY, so a key rotation leaves it matching (decision 0031).
    expect(row.ipHash).toBe(createIpHasher(TEST_HASH_KEY)('127.0.0.1'));

    expect(testApp.emails).toHaveLength(1);
    const [email] = testApp.emails;
    expect(email).toMatchObject({
      template: 'staff-contact-received',
      to: STAFF,
      replyTo: 'ana.visitor@example.test',
      dedupeKey: `contact:${row.id}:${recipientHash(STAFF)}`,
    });
    if (email?.template === 'staff-contact-received') {
      expect(email.variables.inquiryTypeLabel).toBe('Advertising');
      expect(email.variables.inboxUrl).toContain(`/inbox/contact?open=${row.id}`);
    }
  });

  it('answers a repeat with the same Idempotency-Key from the first answer, storing one message', async () => {
    const subject = `Twice ${randomUUID()}`;
    const key = randomUUID();
    const first = await send(message({ subject }), key);
    const second = await send(message({ subject }), key);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.headers[IDEMPOTENCY_REPLAYED_HEADER]).toBe('true');
    expect(await database.client.contactSubmission.count({ where: { subject } })).toBe(1);
    expect(testApp.emails).toHaveLength(1);
  });

  it('needs an Idempotency-Key and a bot-check token that passes', async () => {
    const withoutKey = await send(message(), null);
    expect(withoutKey.statusCode).toBe(400);

    // The bot check runs before the body is validated, so a missing token is refused, not a 400.
    const withoutToken = await send({ ...message(), botCheckToken: undefined });
    expect(withoutToken.statusCode).toBe(403);
    expect(errorOf(withoutToken).code).toBe('BOT_CHECK_FAILED');

    const wrongToken = await send(message({ botCheckToken: 'not-the-test-token' }));
    expect(wrongToken.statusCode).toBe(403);
    expect(errorOf(wrongToken).code).toBe('BOT_CHECK_FAILED');
  });

  it('refuses an inquiry type the settings do not list, and fields that are not valid', async () => {
    const unknownType = await send(message({ inquiryType: 'SALES' }));
    expect(unknownType.statusCode).toBe(400);
    expect(z.array(ValidationIssueSchema).parse(errorOf(unknownType).details)).toEqual([
      { path: 'inquiryType', message: 'Choose one of the listed topics.' },
    ]);

    const invalid = await send(message({ email: 'not an address', message: 'Too short' }));
    expect(invalid.statusCode).toBe(400);
    const paths = z
      .array(ValidationIssueSchema)
      .parse(errorOf(invalid).details)
      .map((issue) => issue.path);
    expect(paths).toEqual(['body.email', 'body.message']);
    expect(testApp.emails).toHaveLength(0);
  });

  it('still answers 201 when the staff email cannot be queued', async () => {
    const failing = await buildTestApp({
      database: database.client,
      redis,
      rateLimits: ROOMY_LIMITS,
      emailOutbox: {
        send: () =>
          Promise.reject(new ServiceUnavailableError('SERVICE_UNAVAILABLE', 'Queue down.')),
      },
    });
    const subject = `Queue down ${randomUUID()}`;
    const response = await send(message({ subject }), randomUUID(), failing);
    expect(response.statusCode, response.body).toBe(201);
    expect(await database.client.contactSubmission.count({ where: { subject } })).toBe(1);
    expect(failing.logLines.some((line) => line.msg === 'Could not queue an email')).toBe(true);
    await failing.close();
  });

  it('allows 5 messages an hour from one address', async () => {
    await redis.flush();
    const limited = await buildTestApp({ database: database.client, redis });
    for (let sent = 0; sent < 5; sent += 1) {
      expect((await send(message(), randomUUID(), limited)).statusCode).toBe(201);
    }
    const sixth = await send(message(), randomUUID(), limited);
    expect(sixth.statusCode).toBe(429);
    expect(sixth.headers['retry-after']).toBeDefined();
    await limited.close();
    await redis.flush();
  });
});

describe('the contact inbox', () => {
  it('lists open messages with the inquiry label, and needs contact.manage', async () => {
    const subject = `Listed ${randomUUID()}`;
    await send(message({ subject, inquiryType: 'COPYRIGHT' }));
    const id = await sentId(subject);

    const response = await admin_(
      'GET',
      `/v1/admin/contact-submissions?status=OPEN&inquiryType=COPYRIGHT&q=${encodeURIComponent(subject)}`,
    );
    expect(response.statusCode, response.body).toBe(200);
    const list = ListBody.parse(response.json());
    expect(list.data.map((item) => item.id)).toEqual([id]);
    expect(list.data[0]?.inquiryTypeLabel).toBe('Copyright');

    const reviewer = await loginAsAdmin(database.client, { permissions: ['reports.manage'] });
    for (const url of ['/v1/admin/contact-submissions', `/v1/admin/contact-submissions/${id}`]) {
      expect((await admin_('GET', url, undefined, reviewer)).statusCode).toBe(403);
    }
    const patch = await admin_(
      'PATCH',
      `/v1/admin/contact-submissions/${id}`,
      { note: 'Mine.', updatedAt: new Date().toISOString() },
      reviewer,
    );
    expect(patch.statusCode).toBe(403);
  });

  it('works a message to resolution, keeping every change and note in order', async () => {
    const subject = `Worked ${randomUUID()}`;
    await send(message({ subject }));
    const id = await sentId(subject);
    const loaded = await detail(id);
    expect(loaded).toMatchObject({
      message: 'Can I advertise my game on Zappyo?',
      resolution: '',
      handledBy: null,
      events: [],
    });

    const noted = await admin_('PATCH', `/v1/admin/contact-submissions/${id}`, {
      note: 'Asked the ads team.',
      updatedAt: loaded.updatedAt,
    });
    expect(noted.statusCode, noted.body).toBe(200);
    const afterNote = DetailBody.parse(noted.json()).data;
    expect(afterNote.status).toBe('NEW');

    const resolved = await admin_('PATCH', `/v1/admin/contact-submissions/${id}`, {
      status: 'RESOLVED',
      priority: 'HIGH',
      resolution: 'Sent the media kit.',
      note: 'Done.',
      updatedAt: afterNote.updatedAt,
    });
    expect(resolved.statusCode, resolved.body).toBe(200);
    const after = DetailBody.parse(resolved.json()).data;
    expect(after).toMatchObject({
      status: 'RESOLVED',
      priority: 'HIGH',
      resolution: 'Sent the media kit.',
      handledBy: { id: admin.adminUserId },
    });
    expect(after.resolvedAt).not.toBeNull();
    expect(
      after.events.map(({ kind, fromValue, toValue, message: text }) => [
        kind,
        fromValue,
        toValue,
        text,
      ]),
    ).toEqual([
      ['NOTE', null, null, 'Asked the ads team.'],
      ['STATUS', 'NEW', 'RESOLVED', 'Done.'],
      ['PRIORITY', 'NORMAL', 'HIGH', ''],
      ['RESOLUTION', null, null, 'Sent the media kit.'],
    ]);
    expect(after.events.every((event) => event.admin?.id === admin.adminUserId)).toBe(true);

    // Opened again: the resolved time goes.
    const reopened = await admin_('PATCH', `/v1/admin/contact-submissions/${id}`, {
      status: 'IN_PROGRESS',
      updatedAt: after.updatedAt,
    });
    expect(DetailBody.parse(reopened.json()).data.resolvedAt).toBeNull();
  });

  it('refuses a change based on an old read, and keeps history rows from being changed', async () => {
    const subject = `Stale ${randomUUID()}`;
    await send(message({ subject }));
    const id = await sentId(subject);
    const loaded = await detail(id);
    await admin_('PATCH', `/v1/admin/contact-submissions/${id}`, {
      priority: 'LOW',
      updatedAt: loaded.updatedAt,
    });
    const stale = await admin_('PATCH', `/v1/admin/contact-submissions/${id}`, {
      priority: 'HIGH',
      updatedAt: loaded.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorOf(stale).code).toBe('STALE_UPDATE');

    await expect(
      database.client.contactSubmissionEvent.updateMany({
        where: { contactSubmissionId: id },
        data: { message: 'rewritten' },
      }),
    ).rejects.toThrow();
  });

  it('answers 404 for a message that does not exist', async () => {
    const response = await admin_('GET', `/v1/admin/contact-submissions/${MISSING_ID}`);
    expect(response.statusCode).toBe(404);
  });
});
