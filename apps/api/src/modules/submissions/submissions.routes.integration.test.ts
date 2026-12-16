/**
 * P6-BE-03, BE-04, BE-05 and BE-07: the developer's side of a submission against a real database, Redis and
 * the local Garage: the form (closed, terms, game types, the daily limit, duplicates, idempotency), the
 * email confirmation and its resend, uploads with the upload token (parts go to storage with the signed
 * URLs, as a browser sends them), "files finished", and the status page.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import {
  CompletedSubmissionUploadSchema,
  CreatedSubmissionSchema,
  dataOf,
  DEVELOPER_TERMS_PAGE_SLUG,
  ErrorBodySchema,
  PublicSubmissionStatusSchema,
  SignedUploadUrlsSchema,
  SUBMISSION_TOKEN_HEADER,
  SubmissionsConfigSchema,
  SubmissionStatusResultSchema,
  SubmissionUploadSessionDetailSchema,
  SubmissionUploadSessionSchema,
  SubmissionUploadTokenSchema,
  SUPER_ADMIN_ROLE_KEY,
  VerifiedSubmissionSchema,
  type SendEmailPayload,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { BOT_CHECK_TEST_TOKEN } from '#src/common/bot-check/index.js';
import { IDEMPOTENCY_REPLAYED_HEADER } from '#src/common/http/idempotency.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { createManualClock } from '#src/common/time/clock.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { WEB_ORIGIN_HEADER } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const HOUR_MS = 60 * 60 * 1000;

/** The buckets themselves are tested on their own; the flow tests send many requests from one address. */
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'submission-create': { limit: 10_000, windowSeconds: 86_400, failClosed: true },
  'email-resend': { limit: 10_000, windowSeconds: 3_600, failClosed: true },
  'submission-upload': { limit: 10_000, windowSeconds: 3_600, failClosed: false },
  'submission-status': { limit: 10_000, windowSeconds: 3_600, failClosed: false },
};
const CreatedBody = dataOf(CreatedSubmissionSchema);
const ConfigBody = dataOf(SubmissionsConfigSchema);
const SessionBody = dataOf(SubmissionUploadSessionSchema);
const SessionDetailBody = dataOf(SubmissionUploadSessionDetailSchema);
const CompletedBody = dataOf(CompletedSubmissionUploadSchema);
const StatusResultBody = dataOf(SubmissionStatusResultSchema);
const StatusBody = dataOf(PublicSubmissionStatusSchema);
const SettingsGroupBody = dataOf(
  z.object({ updatedAt: z.string().nullable(), values: z.record(z.string(), z.unknown()) }),
);

const clock = createManualClock(new Date());
let testApp: TestApp;
let admin: SignedInAdmin;
let termsVersion = '';
let termsPageId = '';

beforeAll(async () => {
  testApp = await buildTestApp({
    database: database.client,
    redis,
    rateLimits: ROOMY_LIMITS,
    environment: STORAGE_ENV,
    clock,
  });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  const page = await database.client.contentPage.create({
    data: {
      slug: DEVELOPER_TERMS_PAGE_SLUG,
      title: 'Developer terms',
      contentHtml: '<p>Terms</p>',
      status: 'PUBLISHED',
      publishedAt: new Date(),
    },
  });
  termsPageId = page.id;
  for (const revisionNumber of [1, 2]) {
    await database.client.contentRevision.create({
      data: {
        entityType: 'CONTENT_PAGE',
        entityId: page.id,
        revisionNumber,
        title: 'Developer terms',
        contentHtml: `<p>Terms ${String(revisionNumber)}</p>`,
      },
    });
  }
  termsVersion = 'developer-terms@r2';
});

beforeEach(() => {
  testApp.emails.length = 0;
  testApp.jobs.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function uniqueEmail(label = 'dev'): string {
  return `${label}-${randomBytes(6).toString('hex')}@example.test`;
}

function form(overrides: Record<string, unknown> = {}) {
  return {
    developerName: 'Tiny Owl <b>Games</b>',
    contactName: 'Ana',
    email: uniqueEmail(),
    website: 'https://owl.example.test',
    gameTitle: `Owl Run ${randomBytes(3).toString('hex')}`,
    description: 'A small runner game about an owl who collects stars at night.',
    gameType: 'HTML5',
    proposedCategories: ['Arcade'],
    supportedDevices: ['DESKTOP', 'PHONE'],
    controls: 'Arrow keys or tap.',
    hasDistributionRights: true,
    acceptedTerms: true,
    termsVersion,
    botCheckToken: BOT_CHECK_TEST_TOKEN,
    ...overrides,
  };
}

function post(url: string, payload: object, headers: Record<string, string> = {}) {
  return testApp.app.inject({
    method: 'POST',
    url,
    headers: { ...WEB_ORIGIN_HEADER, ...headers },
    payload,
  });
}

function create(payload: object, key: string = randomUUID()) {
  return post('/v1/submissions', payload, { 'idempotency-key': key });
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function createOk(overrides: Record<string, unknown> = {}) {
  const response = await create(form(overrides));
  expect(response.statusCode, response.body).toBe(201);
  return CreatedBody.parse(response.json()).data;
}

function tokenOf(url: string): string {
  const token = new URL(url).searchParams.get('token');
  if (token === null) {
    throw new Error('The link has no token.');
  }
  return token;
}

function emailsOf(template: SendEmailPayload['template']): SendEmailPayload[] {
  return testApp.emails.filter((email) => email.template === template);
}

function lastVerifyToken(): string {
  const email = emailsOf('submission-verify-email').at(-1);
  if (email?.template !== 'submission-verify-email') {
    throw new Error('No verify email was queued.');
  }
  return tokenOf(email.variables.verifyUrl);
}

function lastStatusToken(): string {
  const email = testApp.emails.at(-1);
  if (email === undefined || !('statusUrl' in email.variables)) {
    throw new Error('No developer email with a status link was queued.');
  }
  return tokenOf(email.variables.statusUrl);
}

async function setSubmissionsSettings(change: Record<string, unknown>): Promise<void> {
  const current = await testApp.app.inject({
    url: '/v1/admin/settings/submissions',
    cookies: admin.cookies,
  });
  const { updatedAt, values } = SettingsGroupBody.parse(current.json()).data;
  const saved = await testApp.app.inject({
    method: 'PUT',
    url: '/v1/admin/settings/submissions',
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    payload: { values: { ...values, ...change }, updatedAt },
  });
  expect(saved.statusCode, saved.body).toBe(200);
}

// ── Uploads, as the website's upload adapter makes them ─────────────────────────────────────────────

function uploadRequest(
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  uploadToken: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    headers: { ...WEB_ORIGIN_HEADER, [SUBMISSION_TOKEN_HEADER]: uploadToken },
    ...(payload === undefined ? {} : { payload }),
  });
}

async function uploadFile(
  submissionId: string,
  uploadToken: string,
  file:
    | { role: 'GAME_ZIP'; body: Buffer }
    | { role: 'ICON' | 'SCREENSHOT'; body: Buffer; mimeType?: string },
): Promise<string> {
  const base = `/v1/submissions/${submissionId}/upload-sessions`;
  const opened = await uploadRequest('POST', base, uploadToken, {
    role: file.role,
    fileName: file.role === 'GAME_ZIP' ? 'game.zip' : 'image.png',
    sizeBytes: file.body.length,
    ...(file.role === 'GAME_ZIP' ? {} : { mimeType: file.mimeType ?? 'image/png' }),
  });
  expect(opened.statusCode, opened.body).toBe(201);
  const session = SessionBody.parse(opened.json()).data;
  const signed = await uploadRequest('POST', `${base}/${session.id}/parts`, uploadToken, {
    partNumbers: [1],
  });
  expect(signed.statusCode, signed.body).toBe(200);
  const [url] = SignedUploadUrlsSchema.parse(signed.json()).data;
  const put = await fetch(url?.url ?? '', { method: 'PUT', body: file.body });
  expect(put.status).toBe(200);
  const completed = await uploadRequest('POST', `${base}/${session.id}/complete`, uploadToken, {
    parts: [{ partNumber: 1, etag: put.headers.get('etag') ?? '' }],
  });
  expect(completed.statusCode, completed.body).toBe(200);
  return CompletedBody.parse(completed.json()).data.fileId;
}

async function statusOf(submissionId: string) {
  return database.client.gameSubmission.findUniqueOrThrow({ where: { id: submissionId } });
}

// ── The form ─────────────────────────────────────────────────────────────────────────────────────────

describe('GET /v1/submissions/config and POST /v1/submissions', () => {
  it('shows the form’s limits and the current terms version', async () => {
    const response = await testApp.app.inject({ url: '/v1/submissions/config' });
    expect(response.statusCode).toBe(200);
    expect(ConfigBody.parse(response.json()).data).toMatchObject({
      isOpen: true,
      closedReason: null,
      termsVersion,
      maxZipBytes: 500 * 1024 * 1024,
      maxScreenshots: 8,
      imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    });
  });

  it('creates the developer and a PENDING_EMAIL_VERIFICATION submission, and emails a verify link', async () => {
    const email = uniqueEmail('Mixed.Case');
    const created = await createOk({ email: email.toUpperCase() });
    expect(created.status).toBe('PENDING_EMAIL_VERIFICATION');
    expect(created.uploadToken.length).toBeGreaterThan(30);

    const row = await database.client.gameSubmission.findUniqueOrThrow({
      where: { id: created.submissionId },
      include: { developer: true, statusHistory: true },
    });
    expect(row.developer.email).toBe(email.toLowerCase());
    expect(row.acceptedTermsVersion).toBe(termsVersion);
    expect(row.expiresAt?.getTime()).toBe(clock.now().getTime() + 72 * HOUR_MS);
    expect(row.statusHistory).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: 'PENDING_EMAIL_VERIFICATION' }),
    ]);
    // Only hashes are stored.
    const tokens = await database.client.submissionToken.findMany({
      where: { submissionId: created.submissionId },
    });
    expect(tokens.map((token) => token.tokenHash)).not.toContain(created.uploadToken);
    const [verify] = emailsOf('submission-verify-email');
    expect(verify?.to).toBe(email.toLowerCase());
    expect(verify?.dedupeKey).toMatch(/^submission-verify:/u);
    // The email address and tokens are never logged.
    const logged = JSON.stringify(testApp.logLines);
    expect(logged).not.toContain(email.toLowerCase());
    expect(logged).not.toContain(created.uploadToken);
  });

  it('replays the same answer for the same Idempotency-Key', async () => {
    const key = randomUUID();
    const payload = form();
    const first = await create(payload, key);
    const second = await create(payload, key);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.headers[IDEMPOTENCY_REPLAYED_HEADER]).toBe('true');
    expect(second.json()).toEqual(first.json());
    expect(emailsOf('submission-verify-email')).toHaveLength(1);
  });

  it('refuses with SUBMISSIONS_CLOSED when switched off or when the terms page is not published', async () => {
    await setSubmissionsSettings({ isOpen: false });
    const off = await create(form());
    expect(off.statusCode).toBe(403);
    expect(errorOf(off)).toMatchObject({
      code: 'SUBMISSIONS_CLOSED',
      details: { reason: 'SWITCHED_OFF' },
    });
    const config = ConfigBody.parse(
      (await testApp.app.inject({ url: '/v1/submissions/config' })).json(),
    ).data;
    expect(config).toMatchObject({ isOpen: false, closedReason: 'SWITCHED_OFF' });
    await setSubmissionsSettings({ isOpen: true });

    await database.client.contentPage.update({
      where: { id: termsPageId },
      data: { status: 'DRAFT' },
    });
    const noTerms = await create(form());
    expect(errorOf(noTerms)).toMatchObject({
      code: 'SUBMISSIONS_CLOSED',
      details: { reason: 'TERMS_NOT_PUBLISHED' },
    });
    await database.client.contentPage.update({
      where: { id: termsPageId },
      data: { status: 'PUBLISHED' },
    });
    expect((await create(form())).statusCode).toBe(201);
  });

  it('refuses missing rights or terms, and a stale terms version with TERMS_CHANGED', async () => {
    for (const change of [
      { hasDistributionRights: false },
      { acceptedTerms: false },
      { termsVersion: undefined },
    ]) {
      const response = await create(form(change));
      expect(response.statusCode, JSON.stringify(change)).toBe(400);
      expect(errorOf(response).code).toBe('VALIDATION_ERROR');
    }
    const stale = await create(form({ termsVersion: 'developer-terms@r1' }));
    expect(stale.statusCode).toBe(409);
    expect(errorOf(stale)).toMatchObject({
      code: 'TERMS_CHANGED',
      details: { currentVersion: termsVersion },
    });
  });

  it('refuses a game type the settings do not allow', async () => {
    await setSubmissionsSettings({ allowedGameTypes: ['HTML5', 'UNITY_WEBGL'] });
    const response = await create(form({ gameType: 'GODOT' }));
    await setSubmissionsSettings({
      allowedGameTypes: ['HTML5', 'UNITY_WEBGL', 'GODOT', 'PHASER', 'CONSTRUCT', 'EXTERNAL_IFRAME'],
    });
    expect(response.statusCode).toBe(422);
    expect(errorOf(response).code).toBe('GAME_TYPE_NOT_ALLOWED');
  });

  it('refuses an external game without its address', async () => {
    const response = await create(form({ gameType: 'EXTERNAL_IFRAME', externalUrl: '' }));
    expect(response.statusCode).toBe(400);
  });

  it('flags a likely duplicate without blocking it', async () => {
    const email = uniqueEmail('twice');
    const first = await createOk({ email, gameTitle: 'Owl Run Deluxe' });
    const second = await createOk({ email, gameTitle: 'owl run deluxe' });
    const row = await statusOf(second.submissionId);
    expect(row.duplicateOfSubmissionId).toBe(first.submissionId);
    expect((await statusOf(first.submissionId)).duplicateOfSubmissionId).toBeNull();
  });

  it('stops one email address at the daily limit, counted in the database', async () => {
    const email = uniqueEmail('busy');
    for (let count = 0; count < 3; count += 1) {
      await createOk({ email });
    }
    const response = await create(form({ email }));
    expect(response.statusCode).toBe(429);
    expect(errorOf(response).code).toBe('SUBMISSION_LIMIT_REACHED');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    // Another address is not affected.
    expect((await create(form())).statusCode).toBe(201);
  });

  it('applies the submission-create bucket per visitor', async () => {
    const strict = await buildTestApp({
      database: database.client,
      redis,
      rateLimits: {
        ...ROOMY_LIMITS,
        'submission-create': { limit: 1, windowSeconds: 86_400, failClosed: true },
      },
      environment: STORAGE_ENV,
    });
    const send = () =>
      strict.app.inject({
        method: 'POST',
        url: '/v1/submissions',
        headers: {
          ...WEB_ORIGIN_HEADER,
          'idempotency-key': randomUUID(),
          'x-forwarded-for': '203.0.113.77',
        },
        remoteAddress: '203.0.113.77',
        payload: form(),
      });
    const statuses = [(await send()).statusCode, (await send()).statusCode];
    await strict.close();
    expect(statuses).toContain(429);
  });
});

// ── Email confirmation ───────────────────────────────────────────────────────────────────────────────

describe('email confirmation', () => {
  it('verifies once: the link is single use, and a made-up link is refused', async () => {
    const created = await createOk();
    const token = lastVerifyToken();
    const verified = await post('/v1/submissions/verify-email', { token });
    expect(verified.statusCode, verified.body).toBe(200);
    expect(dataOf(VerifiedSubmissionSchema).parse(verified.json()).data).toMatchObject({
      submissionId: created.submissionId,
      status: 'AWAITING_FILES',
    });
    const again = await post('/v1/submissions/verify-email', { token });
    expect(again.statusCode).toBe(400);
    expect(errorOf(again).code).toBe('INVALID_TOKEN');
    const madeUp = await post('/v1/submissions/verify-email', { token: 'x'.repeat(43) });
    expect(errorOf(madeUp).code).toBe('INVALID_TOKEN');
    expect((await statusOf(created.submissionId)).emailVerifiedAt).not.toBeNull();
  });

  it('refuses an expired link, and resends a fresh one for it', async () => {
    const created = await createOk();
    const token = lastVerifyToken();
    clock.advance(25 * HOUR_MS);
    try {
      const expired = await post('/v1/submissions/verify-email', { token });
      expect(errorOf(expired).code).toBe('INVALID_TOKEN');
      testApp.emails.length = 0;
      const resent = await post('/v1/submissions/resend-verification', {
        token,
        botCheckToken: BOT_CHECK_TEST_TOKEN,
      });
      expect(resent.statusCode).toBe(202);
      const fresh = lastVerifyToken();
      expect(fresh).not.toBe(token);
      expect((await post('/v1/submissions/verify-email', { token: fresh })).statusCode).toBe(200);
      expect((await statusOf(created.submissionId)).status).toBe('AWAITING_FILES');
    } finally {
      clock.set(new Date());
    }
  });

  it('resends from the form with the upload token, and refuses a wrong one', async () => {
    const created = await createOk();
    testApp.emails.length = 0;
    const resent = await post('/v1/submissions/resend-verification', {
      submissionId: created.submissionId,
      uploadToken: created.uploadToken,
      botCheckToken: BOT_CHECK_TEST_TOKEN,
    });
    expect(resent.statusCode).toBe(202);
    expect(emailsOf('submission-verify-email')).toHaveLength(1);
    const other = await createOk();
    const wrong = await post('/v1/submissions/resend-verification', {
      submissionId: created.submissionId,
      uploadToken: other.uploadToken,
      botCheckToken: BOT_CHECK_TEST_TOKEN,
    });
    expect(wrong.statusCode).toBe(403);
    const unknown = await post('/v1/submissions/resend-verification', {
      token: 'y'.repeat(43),
      botCheckToken: BOT_CHECK_TEST_TOKEN,
    });
    expect(errorOf(unknown).code).toBe('INVALID_TOKEN');
  });

  it('limits resends with the email-resend bucket', async () => {
    const created = await createOk();
    const strict = await buildTestApp({
      database: database.client,
      redis,
      rateLimits: {
        ...ROOMY_LIMITS,
        'email-resend': { limit: 2, windowSeconds: 3_600, failClosed: true },
      },
      environment: STORAGE_ENV,
    });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await strict.app.inject({
        method: 'POST',
        url: '/v1/submissions/resend-verification',
        headers: WEB_ORIGIN_HEADER,
        remoteAddress: '198.51.100.23',
        payload: {
          submissionId: created.submissionId,
          uploadToken: created.uploadToken,
          botCheckToken: BOT_CHECK_TEST_TOKEN,
        },
      });
      statuses.push(response.statusCode);
    }
    await strict.close();
    expect(statuses.slice(0, 2)).toEqual([202, 202]);
    expect(statuses.slice(2)).toEqual([429, 429]);
  });
});

// ── Uploads ──────────────────────────────────────────────────────────────────────────────────────────

describe('uploads with the upload token', () => {
  it('uploads a ZIP and an icon, resumes, finishes, and moves to SCANNING once verified', async () => {
    const created = await createOk();
    const verifyToken = lastVerifyToken();
    const base = `/v1/submissions/${created.submissionId}/upload-sessions`;

    // Open, then read the session back as a browser does when it resumes.
    const zip = Buffer.from(`PK fake zip ${randomBytes(8).toString('hex')}`);
    const opened = await uploadRequest('POST', base, created.uploadToken, {
      role: 'GAME_ZIP',
      fileName: 'owl.zip',
      sizeBytes: zip.length,
    });
    expect(opened.statusCode, opened.body).toBe(201);
    const session = SessionBody.parse(opened.json()).data;
    expect(session).toMatchObject({ role: 'GAME_ZIP', status: 'OPEN', partCount: 1 });
    const resumed = await uploadRequest('GET', `${base}/${session.id}`, created.uploadToken);
    expect(SessionDetailBody.parse(resumed.json()).data.uploadedParts).toEqual([]);
    const aborted = await uploadRequest('DELETE', `${base}/${session.id}`, created.uploadToken);
    expect(aborted.statusCode).toBe(204);

    await uploadFile(created.submissionId, created.uploadToken, { role: 'GAME_ZIP', body: zip });
    // Not all required files yet: no icon.
    const early = await uploadRequest(
      'POST',
      `/v1/submissions/${created.submissionId}/uploads-finished`,
      created.uploadToken,
    );
    expect(early.statusCode).toBe(422);
    expect(errorOf(early)).toMatchObject({
      code: 'SUBMISSION_FILES_MISSING',
      details: { missing: ['ICON'] },
    });
    await uploadFile(created.submissionId, created.uploadToken, {
      role: 'ICON',
      body: Buffer.from('png bytes'),
    });
    const finished = await uploadRequest(
      'POST',
      `/v1/submissions/${created.submissionId}/uploads-finished`,
      created.uploadToken,
    );
    expect(StatusResultBody.parse(finished.json()).data.status).toBe('PENDING_EMAIL_VERIFICATION');

    // Every file went to quarantine, owned by the submission.
    const sessions = await database.client.uploadSession.findMany({
      where: { submissionId: created.submissionId, status: 'COMPLETED' },
    });
    expect(sessions.map((row) => row.submissionFileRole).sort()).toEqual(['GAME_ZIP', 'ICON']);
    expect(sessions.every((row) => row.createdByAdminId === null)).toBe(true);

    testApp.emails.length = 0;
    const verified = await post('/v1/submissions/verify-email', { token: verifyToken });
    expect(dataOf(VerifiedSubmissionSchema).parse(verified.json()).data.status).toBe('SCANNING');
    const row = await statusOf(created.submissionId);
    expect(row.previewKey).toMatch(/^[a-z0-9]{4,32}$/u);
    expect(row.expiresAt).toBeNull();
    expect(testApp.jobs.filter((job) => job.name === 'scan-submission-file')).toHaveLength(2);
    expect(emailsOf('submission-received')).toHaveLength(1);
  });

  it('refuses a token for another submission and an expired token', async () => {
    const first = await createOk();
    const second = await createOk();
    const url = `/v1/submissions/${first.submissionId}/upload-sessions`;
    const body = { role: 'ICON', fileName: 'icon.png', mimeType: 'image/png', sizeBytes: 100 };
    const wrong = await uploadRequest('POST', url, second.uploadToken, body);
    expect(wrong.statusCode).toBe(403);
    clock.advance(25 * HOUR_MS);
    try {
      const expired = await uploadRequest('POST', url, first.uploadToken, body);
      expect(expired.statusCode).toBe(403);
    } finally {
      clock.set(new Date());
    }
    expect((await uploadRequest('POST', url, first.uploadToken, body)).statusCode).toBe(201);
  });

  it('refuses an over-size file before signing anything, and limits screenshots', async () => {
    await setSubmissionsSettings({ maxScreenshots: 1, maxImageSizeMb: 1 });
    try {
      const created = await createOk();
      const url = `/v1/submissions/${created.submissionId}/upload-sessions`;
      const tooBig = await uploadRequest('POST', url, created.uploadToken, {
        role: 'SCREENSHOT',
        fileName: 'big.png',
        mimeType: 'image/png',
        sizeBytes: 1024 * 1024 + 1,
      });
      expect(tooBig.statusCode).toBe(413);
      expect(errorOf(tooBig).code).toBe('UPLOAD_TOO_LARGE');
      expect(
        await database.client.uploadSession.count({
          where: { submissionId: created.submissionId },
        }),
      ).toBe(0);

      await uploadFile(created.submissionId, created.uploadToken, {
        role: 'SCREENSHOT',
        body: Buffer.from('one'),
      });
      const second = await uploadRequest('POST', url, created.uploadToken, {
        role: 'SCREENSHOT',
        fileName: 'two.png',
        mimeType: 'image/png',
        sizeBytes: 3,
      });
      expect(second.statusCode).toBe(422);
      expect(errorOf(second).code).toBe('SUBMISSION_FILE_LIMIT');
    } finally {
      await setSubmissionsSettings({ maxScreenshots: 8, maxImageSizeMb: 5 });
    }
  });

  it('refuses a ZIP for an external game', async () => {
    const created = await createOk({
      gameType: 'EXTERNAL_IFRAME',
      externalUrl: 'https://owl.example.test/play',
    });
    const response = await uploadRequest(
      'POST',
      `/v1/submissions/${created.submissionId}/upload-sessions`,
      created.uploadToken,
      { role: 'GAME_ZIP', fileName: 'owl.zip', sizeBytes: 10 },
    );
    expect(response.statusCode).toBe(422);
    expect(errorOf(response).code).toBe('SUBMISSION_FILE_LIMIT');
  });

  it('refuses uploads once the submission left the upload stage', async () => {
    const created = await createOk();
    await database.client.gameSubmission.update({
      where: { id: created.submissionId },
      data: { status: 'PENDING_REVIEW' },
    });
    const response = await uploadRequest(
      'POST',
      `/v1/submissions/${created.submissionId}/upload-sessions`,
      created.uploadToken,
      { role: 'ICON', fileName: 'icon.png', mimeType: 'image/png', sizeBytes: 10 },
    );
    expect(response.statusCode).toBe(409);
    expect(errorOf(response).code).toBe('INVALID_STATE_TRANSITION');
  });

  it('replaces the icon when a new one is uploaded, and deletes a removed file', async () => {
    const created = await createOk();
    const first = await uploadFile(created.submissionId, created.uploadToken, {
      role: 'ICON',
      body: Buffer.from('first'),
    });
    const second = await uploadFile(created.submissionId, created.uploadToken, {
      role: 'ICON',
      body: Buffer.from('second'),
    });
    const icons = await database.client.submissionFile.findMany({
      where: { submissionId: created.submissionId, role: 'ICON' },
    });
    expect(icons.map((file) => file.id)).toEqual([second]);
    expect(first).not.toBe(second);
    const removed = await uploadRequest(
      'DELETE',
      `/v1/submissions/${created.submissionId}/files/${second}`,
      created.uploadToken,
    );
    expect(removed.statusCode).toBe(204);
    expect(
      await database.client.submissionFile.count({ where: { submissionId: created.submissionId } }),
    ).toBe(0);
  });
});

// ── The status page ──────────────────────────────────────────────────────────────────────────────────

describe('the status page', () => {
  it('shows the status with a valid token, never internal notes, and 404 for a bad token', async () => {
    const created = await createOk();
    const verifyToken = lastVerifyToken();
    await uploadFile(created.submissionId, created.uploadToken, {
      role: 'GAME_ZIP',
      body: Buffer.from('zip'),
    });
    await uploadFile(created.submissionId, created.uploadToken, {
      role: 'ICON',
      body: Buffer.from('icon'),
    });
    await uploadRequest(
      'POST',
      `/v1/submissions/${created.submissionId}/uploads-finished`,
      created.uploadToken,
    );
    testApp.emails.length = 0;
    await post('/v1/submissions/verify-email', { token: verifyToken });
    const statusToken = lastStatusToken();
    await database.client.submissionReview.create({
      data: {
        submissionId: created.submissionId,
        adminUserId: admin.adminUserId,
        kind: 'NOTE',
        message: 'INTERNAL: looks like a copy of another game',
        isInternal: true,
      },
    });

    const response = await post('/v1/submissions/status', { token: statusToken });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    const status = StatusBody.parse(response.json()).data;
    expect(status).toMatchObject({
      submissionId: created.submissionId,
      status: 'SCANNING',
      canUpload: false,
      changeRequestMessage: null,
    });
    expect(status.files.map((file) => file.role).sort()).toEqual(['GAME_ZIP', 'ICON']);
    expect(response.body).not.toContain('INTERNAL');
    expect(response.body).not.toContain('scan');

    const bad = await post('/v1/submissions/status', { token: 'z'.repeat(43) });
    expect(bad.statusCode).toBe(404);
    // The upload token is not a status token.
    expect((await post('/v1/submissions/status', { token: created.uploadToken })).statusCode).toBe(
      404,
    );
    // A new upload token only while changes are requested.
    const early = await post('/v1/submissions/status/upload-token', { token: statusToken });
    expect(early.statusCode).toBe(409);
    await database.client.gameSubmission.update({
      where: { id: created.submissionId },
      data: { status: 'CHANGES_REQUESTED' },
    });
    const fresh = await post('/v1/submissions/status/upload-token', { token: statusToken });
    expect(fresh.statusCode).toBe(200);
    const upload = dataOf(SubmissionUploadTokenSchema).parse(fresh.json()).data;
    expect(upload.submissionId).toBe(created.submissionId);
    expect(upload.uploadToken).not.toBe(created.uploadToken);
  });
});
