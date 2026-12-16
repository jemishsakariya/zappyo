/**
 * P6-BE-06 (the API's half), BE-08, BE-09, BE-10 and BE-11: the review queue against a real database, Redis
 * and the local Garage: reading and filters, notes, checked images and short-lived downloads, the email
 * preview, decisions (history, audit and one email each; one winner when two reviewers act at once), the
 * re-upload after a change request, the private preview and its check, conversion to a draft game, and
 * the worker's scan-finished route.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';
import {
  AdminGameSchema,
  AdminSubmissionListItemSchema,
  AdminSubmissionSchema,
  CompletedSubmissionUploadSchema,
  ConvertedSubmissionSchema,
  dataOf,
  DEFAULT_RUNTIME_CONFIG,
  EmailPreviewSchema,
  ErrorBodySchema,
  GAME_CHECK_RESPONSE_HEADERS,
  listOf,
  PreviewTokenSchema,
  SignedUploadUrlsSchema,
  SUBMISSION_TOKEN_HEADER,
  SubmissionFileDownloadSchema,
  SubmissionFileScanResultSchema,
  SubmissionScanFinishedSchema,
  SubmissionStatusResultSchema,
  SubmissionUploadSessionSchema,
  SubmissionUploadTokenSchema,
  SUPER_ADMIN_ROLE_KEY,
  type GameType,
  type SendEmailPayload,
  type SubmissionScanStatus,
  type SubmissionStatus,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { createManualClock } from '#src/common/time/clock.js';
import {
  buildTestApp,
  TEST_ADMIN_ORIGIN,
  TEST_INTERNAL_SECRET,
  type TestApp,
} from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { WEB_ORIGIN_HEADER } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const DOMAIN = (STORAGE_ENV.GAME_DOMAIN ?? '').replace(/:\d+$/, '');
const STAFF = 'staff.reviewers@example.test';
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'submission-upload': { limit: 10_000, windowSeconds: 3_600, failClosed: false },
  'submission-status': { limit: 10_000, windowSeconds: 3_600, failClosed: false },
};
const DetailBody = dataOf(AdminSubmissionSchema);
const ListBody = listOf(AdminSubmissionListItemSchema);
const SettingsGroupBody = dataOf(
  z.object({ updatedAt: z.string().nullable(), values: z.record(z.string(), z.unknown()) }),
);

let testApp: TestApp;
let storage: Storage;
let superAdmin: SignedInAdmin;
let reviewer: SignedInAdmin;
let viewer: SignedInAdmin;

beforeAll(async () => {
  storage = createStorage(parseStorageConfig(STORAGE_ENV));
  testApp = await buildTestApp({
    database: database.client,
    redis,
    rateLimits: ROOMY_LIMITS,
    environment: STORAGE_ENV,
  });
  superAdmin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  reviewer = await loginAsAdmin(database.client, {
    permissions: ['submissions.view', 'submissions.review'],
  });
  viewer = await loginAsAdmin(database.client, { permissions: ['submissions.view'] });
  const current = await testApp.app.inject({
    url: '/v1/admin/settings/email',
    cookies: superAdmin.cookies,
  });
  const { updatedAt, values } = SettingsGroupBody.parse(current.json()).data;
  const saved = await testApp.app.inject({
    method: 'PUT',
    url: '/v1/admin/settings/email',
    cookies: superAdmin.cookies,
    headers: superAdmin.writeHeaders,
    payload: { values: { ...values, staffNotificationAddresses: [STAFF] }, updatedAt },
  });
  expect(saved.statusCode, saved.body).toBe(200);
});

beforeEach(() => {
  testApp.emails.length = 0;
  testApp.jobs.length = 0;
});

afterAll(async () => {
  await testApp.close();
  storage.close();
});

function unique(): string {
  return randomBytes(6).toString('hex');
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

function adminRequest(
  actor: SignedInAdmin,
  method: 'GET' | 'POST',
  url: string,
  payload?: object,
  app = testApp,
) {
  return app.app.inject({
    method,
    url,
    cookies: actor.cookies,
    ...(method === 'GET' ? {} : { headers: actor.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function emailsOf(template: SendEmailPayload['template']): SendEmailPayload[] {
  return testApp.emails.filter((email) => email.template === template);
}

// ── A submission as the scan leaves it ──────────────────────────────────────────────────────────────

interface Seeded {
  id: string;
  title: string;
  developerId: string;
  developerEmail: string;
  previewKey: string;
  previewBuildId: string;
  zipFileId: string;
  zipSessionId: string;
  iconFileId: string;
}

interface SeedOptions {
  zipScan?: SubmissionScanStatus;
  gameType?: GameType;
  thirdPartySdkDetails?: string;
  title?: string;
  developerName?: string;
}

/** A new id in the project's format (UUID v7), as the database makes them. */
async function newId(): Promise<string> {
  const [row] = await database.client.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
  return row?.id ?? '';
}

function cleanScanResult() {
  return SubmissionFileScanResultSchema.parse({
    problem: null,
    checks: {
      malware: { status: 'CLEAN', signature: null, path: null },
      forbiddenFiles: [],
      unknownFileTypes: [],
      findings: [],
      skippedFiles: [],
    },
    detection: null,
    fileCount: 1,
    totalSizeBytes: 20,
    previewRuntimeConfig: {
      ...structuredClone(DEFAULT_RUNTIME_CONFIG),
      aspectRatio: '4:3',
      sdkCapabilities: ['LIFECYCLE'],
      updatedAt: null,
    },
    log: [],
  });
}

async function seedSubmission(
  status: SubmissionStatus,
  options: SeedOptions = {},
): Promise<Seeded> {
  const developerEmail = `dev-${unique()}@example.test`;
  const developer = await database.client.developer.create({
    data: { name: options.developerName ?? 'Owl <b>Games</b>', email: developerEmail },
  });
  const title = options.title ?? `Owl Run ${unique()}`;
  const previewKey = `s${unique()}`;
  const submission = await database.client.gameSubmission.create({
    data: {
      developerId: developer.id,
      gameTitle: title,
      description: 'A small runner game about an owl who collects stars at night.',
      gameType: options.gameType ?? 'HTML5',
      supportedDevices: ['DESKTOP'],
      thirdPartySdkDetails: options.thirdPartySdkDetails ?? '',
      hasDistributionRights: true,
      acceptedTermsAt: new Date(),
      acceptedTermsVersion: 'developer-terms@r1',
      idempotencyKey: randomUUID(),
      status,
      previewKey,
      emailVerifiedAt: new Date(),
      filesFinishedAt: new Date(),
    },
  });
  const zipSessionId = await newId();
  const iconSessionId = await newId();
  for (const [id, role, kind, key] of [
    [zipSessionId, 'GAME_ZIP', 'ZIP', storageKeys.uploadArchive(zipSessionId)],
    [iconSessionId, 'ICON', 'SINGLE_FILE', storageKeys.uploadFile(iconSessionId, 'original')],
  ] as const) {
    await database.client.uploadSession.create({
      data: {
        id,
        purpose: 'SUBMISSION_FILE',
        kind,
        status: 'COMPLETED',
        storageKey: key,
        fileName: role === 'GAME_ZIP' ? 'owl.zip' : 'icon.png',
        declaredSizeBytes: 20n,
        submissionId: submission.id,
        submissionFileRole: role,
        expiresAt: new Date(Date.now() + 3_600_000),
        completedAt: new Date(),
      },
    });
    await storage.putObject('quarantine', key, Buffer.from(`${role} bytes`), {
      contentType: role === 'GAME_ZIP' ? 'application/zip' : 'image/png',
    });
  }
  const zipScan = options.zipScan ?? 'CLEAN';
  const previewBuildId = await newId();
  const zip = await database.client.submissionFile.create({
    data: {
      submissionId: submission.id,
      role: 'GAME_ZIP',
      uploadSessionId: zipSessionId,
      storageKey: storageKeys.uploadArchive(zipSessionId),
      fileName: 'owl.zip',
      sizeBytes: 20n,
      checksumSha256: 'a'.repeat(64),
      scanStatus: zipScan,
      scanResult:
        zipScan === 'UNSAFE'
          ? {
              ...cleanScanResult(),
              problem: { code: 'ZIP_BOMB_SUSPECTED', message: 'The archive expands too much.' },
              previewRuntimeConfig: null,
            }
          : cleanScanResult(),
      previewBuildId,
      previewStatus: zipScan === 'CLEAN' ? 'READY' : 'NONE',
      previewEntryPoint: 'index.html',
      previewEngine: 'HTML5',
    },
  });
  const icon = await database.client.submissionFile.create({
    data: {
      submissionId: submission.id,
      role: 'ICON',
      uploadSessionId: iconSessionId,
      storageKey: storageKeys.uploadFile(iconSessionId, 'original'),
      fileName: 'icon.png',
      sizeBytes: 20n,
      checksumSha256: 'b'.repeat(64),
      mimeType: 'image/png',
      width: 512,
      height: 512,
      scanStatus: 'CLEAN',
      scanResult: { ...cleanScanResult(), previewRuntimeConfig: null, fileCount: null },
    },
  });
  await storage.putObject(
    'quarantine',
    storageKeys.submissionImagePreview(submission.id, icon.id),
    Buffer.from('RIFF webp preview'),
    { contentType: 'image/webp' },
  );
  await storage.putObject(
    'games',
    storageKeys.submissionBuildFile(submission.id, previewBuildId, 'index.html'),
    '<p>owl</p>',
    { contentType: 'text/html; charset=utf-8' },
  );
  return {
    id: submission.id,
    title,
    developerId: developer.id,
    developerEmail,
    previewKey,
    previewBuildId,
    zipFileId: zip.id,
    zipSessionId,
    iconFileId: icon.id,
  };
}

async function submissionRow(id: string) {
  return database.client.gameSubmission.findUniqueOrThrow({
    where: { id },
    include: { statusHistory: true, reviews: true, files: true },
  });
}

async function auditActions(entityId: string): Promise<string[]> {
  const rows = await database.client.auditLog.findMany({
    where: { entityId },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((row) => row.action);
}

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────────

describe('reading the queue', () => {
  it('lets submissions.view read and filter, and never sends storage keys', async () => {
    const tag = unique();
    const html = await seedSubmission('PENDING_REVIEW', { title: `Star ${tag}` });
    const unity = await seedSubmission('PENDING_REVIEW', {
      title: `Star ${tag} Unity`,
      gameType: 'UNITY_WEBGL',
    });
    const scanning = await seedSubmission('SCANNING', { title: `Star ${tag} Scan` });

    const all = ListBody.parse(
      (await adminRequest(viewer, 'GET', `/v1/admin/submissions?q=${tag}`)).json(),
    );
    expect(all.data.map((item) => item.id).sort()).toEqual([html.id, unity.id, scanning.id].sort());
    const byStatus = ListBody.parse(
      (
        await adminRequest(viewer, 'GET', `/v1/admin/submissions?q=${tag}&status=PENDING_REVIEW`)
      ).json(),
    );
    expect(byStatus.data.map((item) => item.id).sort()).toEqual([html.id, unity.id].sort());
    const byType = ListBody.parse(
      (
        await adminRequest(viewer, 'GET', `/v1/admin/submissions?q=${tag}&gameType=UNITY_WEBGL`)
      ).json(),
    );
    expect(byType.data.map((item) => item.id)).toEqual([unity.id]);
    const byDeveloper = ListBody.parse(
      (
        await adminRequest(viewer, 'GET', `/v1/admin/submissions?developerId=${html.developerId}`)
      ).json(),
    );
    expect(byDeveloper.data.map((item) => item.id)).toEqual([html.id]);
    const byEmail = ListBody.parse(
      (
        await adminRequest(
          viewer,
          'GET',
          `/v1/admin/submissions?q=${encodeURIComponent(html.developerEmail)}`,
        )
      ).json(),
    );
    expect(byEmail.data.map((item) => item.id)).toEqual([html.id]);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const future = ListBody.parse(
      (await adminRequest(viewer, 'GET', `/v1/admin/submissions?q=${tag}&from=${tomorrow}`)).json(),
    );
    expect(future.data).toEqual([]);

    const detail = await adminRequest(viewer, 'GET', `/v1/admin/submissions/${html.id}`);
    expect(detail.statusCode, detail.body).toBe(200);
    const submission = DetailBody.parse(detail.json()).data;
    expect(submission.isPreviewAvailable).toBe(true);
    expect(submission.files.find((file) => file.role === 'ICON')?.hasImagePreview).toBe(true);
    expect(detail.body).not.toContain('uploads/');
    expect(detail.body).not.toContain('submissions/');
    expect(detail.body).not.toContain(html.previewKey);
  });

  it('refuses the queue without submissions.view and writes without submissions.review', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const nobody = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    expect((await adminRequest(nobody, 'GET', '/v1/admin/submissions')).statusCode).toBe(403);
    for (const [url, payload] of [
      [`/v1/admin/submissions/${seeded.id}/notes`, { message: 'hi' }],
      [`/v1/admin/submissions/${seeded.id}/approve`, {}],
      [`/v1/admin/submissions/${seeded.id}/reject`, { reason: 'no' }],
      [`/v1/admin/submissions/${seeded.id}/request-changes`, { message: 'fix' }],
      [`/v1/admin/submissions/${seeded.id}/preview-token`, undefined],
      [`/v1/admin/submissions/${seeded.id}/convert`, undefined],
    ] as const) {
      expect((await adminRequest(viewer, 'POST', url, payload)).statusCode, url).toBe(403);
    }
    expect(
      (
        await adminRequest(
          viewer,
          'GET',
          `/v1/admin/submissions/${seeded.id}/files/${seeded.zipFileId}/download`,
        )
      ).statusCode,
    ).toBe(403);
  });

  it('adds internal notes', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const response = await adminRequest(
      reviewer,
      'POST',
      `/v1/admin/submissions/${seeded.id}/notes`,
      { message: 'Checked the controls; fine.' },
    );
    expect(response.statusCode, response.body).toBe(201);
    const detail = DetailBody.parse(response.json()).data;
    expect(detail.reviews).toEqual([
      expect.objectContaining({
        kind: 'NOTE',
        isInternal: true,
        message: 'Checked the controls; fine.',
      }),
    ]);
    expect(detail.status).toBe('PENDING_REVIEW');
    expect(testApp.emails).toEqual([]);
  });

  it('serves the checked WebP copy of an image, privately, and nothing for a ZIP', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const image = await adminRequest(
      viewer,
      'GET',
      `/v1/admin/submissions/${seeded.id}/files/${seeded.iconFileId}/image`,
    );
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/webp');
    expect(image.headers['cache-control']).toBe('private, no-store');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.body).toBe('RIFF webp preview');
    const zip = await adminRequest(
      viewer,
      'GET',
      `/v1/admin/submissions/${seeded.id}/files/${seeded.zipFileId}/image`,
    );
    expect(zip.statusCode).toBe(404);
  });

  it('gives a five-minute download link for a checked file, and logs it', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const response = await adminRequest(
      reviewer,
      'GET',
      `/v1/admin/submissions/${seeded.id}/files/${seeded.zipFileId}/download`,
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('private, no-store');
    const { url, expiresAt } = dataOf(SubmissionFileDownloadSchema).parse(response.json()).data;
    expect(new URL(url).searchParams.get('X-Amz-Expires')).toBe('300');
    expect(new URL(url).searchParams.get('response-content-disposition')).toContain('attachment');
    expect(new Date(expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(300_000);
    const downloaded = await fetch(url);
    expect(downloaded.status).toBe(200);
    expect(await downloaded.text()).toBe('GAME_ZIP bytes');
    expect(await auditActions(seeded.id)).toContain('submissions.file_downloaded');
    const audit = await database.client.auditLog.findFirstOrThrow({
      where: { entityId: seeded.id, action: 'submissions.file_downloaded' },
    });
    expect(JSON.stringify(audit)).not.toContain('X-Amz-Signature');
  });

  it('refuses to download an unsafe file', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW', { zipScan: 'UNSAFE' });
    const response = await adminRequest(
      reviewer,
      'GET',
      `/v1/admin/submissions/${seeded.id}/files/${seeded.zipFileId}/download`,
    );
    expect(response.statusCode).toBe(422);
  });

  it('previews the decision email with the reviewer’s text escaped', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const response = await adminRequest(
      reviewer,
      'POST',
      `/v1/admin/submissions/${seeded.id}/email-preview`,
      { decision: 'REJECT', reason: 'It copies <script>another</script> game.' },
    );
    expect(response.statusCode, response.body).toBe(200);
    const preview = dataOf(EmailPreviewSchema).parse(response.json()).data;
    expect(preview.html).toContain('&lt;script&gt;');
    expect(preview.html).not.toContain('<script>another');
    expect(preview.text).toContain('It copies <script>another</script> game.');
    expect(testApp.emails).toEqual([]);
  });
});

// ── Decisions ────────────────────────────────────────────────────────────────────────────────────────

describe('decisions', () => {
  it.each([
    [
      'request-changes',
      { message: 'Add a pause button.' },
      'CHANGES_REQUESTED',
      'submission-changes-requested',
      'submissions.changes_requested',
      'REQUEST_CHANGES',
    ],
    [
      'approve',
      { message: 'Lovely game.' },
      'APPROVED',
      'submission-approved',
      'submissions.approved',
      'APPROVE',
    ],
    [
      'reject',
      { reason: 'It is not your game.' },
      'REJECTED',
      'submission-rejected',
      'submissions.rejected',
      'REJECT',
    ],
  ] as const)(
    '%s writes history, a review, an audit entry and one email',
    async (path, payload, status, template, action, kind) => {
      const seeded = await seedSubmission('PENDING_REVIEW');
      const response = await adminRequest(
        reviewer,
        'POST',
        `/v1/admin/submissions/${seeded.id}/${path}`,
        payload,
      );
      expect(response.statusCode, response.body).toBe(200);
      expect(DetailBody.parse(response.json()).data.status).toBe(status);
      const row = await submissionRow(seeded.id);
      expect(row.statusHistory).toEqual([
        expect.objectContaining({
          fromStatus: 'PENDING_REVIEW',
          toStatus: status,
          changedByAdminId: reviewer.adminUserId,
          emailKind: template,
        }),
      ]);
      expect(row.reviews).toEqual([expect.objectContaining({ kind, isInternal: false })]);
      expect(await auditActions(seeded.id)).toEqual([action]);
      expect(testApp.emails).toHaveLength(1);
      const [email] = testApp.emails;
      expect(email?.template).toBe(template);
      expect(email?.to).toBe(seeded.developerEmail);
      expect(email?.dedupeKey).toBe(`${template}:${row.statusHistory[0]?.id ?? ''}`);
      if (status === 'REJECTED') {
        expect(row.rejectionReason).toBe('It is not your game.');
      }
      if (status === 'CHANGES_REQUESTED') {
        expect(row.expiresAt).not.toBeNull();
        expect(row.filesFinishedAt).toBeNull();
      }
    },
  );

  it('refuses a rejection without a reason and a change request without a message', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    for (const [path, payload] of [
      ['reject', {}],
      ['reject', { reason: '   ' }],
      ['request-changes', { message: '' }],
    ] as const) {
      const response = await adminRequest(
        reviewer,
        'POST',
        `/v1/admin/submissions/${seeded.id}/${path}`,
        payload,
      );
      expect(response.statusCode, path).toBe(400);
    }
    expect((await submissionRow(seeded.id)).status).toBe('PENDING_REVIEW');
  });

  it('refuses a decision the status does not allow', async () => {
    const seeded = await seedSubmission('SCANNING');
    const response = await adminRequest(
      reviewer,
      'POST',
      `/v1/admin/submissions/${seeded.id}/approve`,
      {},
    );
    expect(response.statusCode).toBe(409);
    expect(errorOf(response).code).toBe('SUBMISSION_STATUS_CHANGED');
  });

  it('lets one of two reviewers acting at once win; the other gets SUBMISSION_STATUS_CHANGED', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const other = await loginAsAdmin(database.client, {
      permissions: ['submissions.view', 'submissions.review'],
    });
    const [first, second] = await Promise.all([
      adminRequest(reviewer, 'POST', `/v1/admin/submissions/${seeded.id}/approve`, {}),
      adminRequest(other, 'POST', `/v1/admin/submissions/${seeded.id}/reject`, {
        reason: 'Not ours.',
      }),
    ]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409]);
    const loser = first.statusCode === 409 ? first : second;
    expect(errorOf(loser).code).toBe('SUBMISSION_STATUS_CHANGED');
    const row = await submissionRow(seeded.id);
    expect(row.statusHistory).toHaveLength(1);
    expect(row.reviews).toHaveLength(1);
    expect(testApp.emails).toHaveLength(1);
  });

  it('approving creates no game and changes no game’s status: approval never publishes', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const gamesBefore = await database.client.game.findMany({
      select: { id: true, status: true },
      orderBy: { id: 'asc' },
    });
    const response = await adminRequest(
      reviewer,
      'POST',
      `/v1/admin/submissions/${seeded.id}/approve`,
      {},
    );
    expect(response.statusCode).toBe(200);
    const gamesAfter = await database.client.game.findMany({
      select: { id: true, status: true },
      orderBy: { id: 'asc' },
    });
    expect(gamesAfter).toEqual(gamesBefore);
    expect(await database.client.game.count({ where: { sourceSubmissionId: seeded.id } })).toBe(0);
    expect(testApp.jobs).toEqual([]);
  });

  it('takes new files after a change request and returns the submission to scanning', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    await adminRequest(reviewer, 'POST', `/v1/admin/submissions/${seeded.id}/request-changes`, {
      message: 'The game does not start on phones.',
    });
    const [email] = emailsOf('submission-changes-requested');
    if (email?.template !== 'submission-changes-requested') {
      throw new Error('No change request email was queued.');
    }
    const statusToken = new URL(email.variables.statusUrl).searchParams.get('token') ?? '';
    const tokenResponse = await testApp.app.inject({
      method: 'POST',
      url: '/v1/submissions/status/upload-token',
      headers: WEB_ORIGIN_HEADER,
      payload: { token: statusToken },
    });
    expect(tokenResponse.statusCode, tokenResponse.body).toBe(200);
    const { uploadToken } = dataOf(SubmissionUploadTokenSchema).parse(tokenResponse.json()).data;

    const headers = { ...WEB_ORIGIN_HEADER, [SUBMISSION_TOKEN_HEADER]: uploadToken };
    const base = `/v1/submissions/${seeded.id}/upload-sessions`;
    const zip = Buffer.from(`new zip ${unique()}`);
    const opened = await testApp.app.inject({
      method: 'POST',
      url: base,
      headers,
      payload: { role: 'GAME_ZIP', fileName: 'owl-2.zip', sizeBytes: zip.length },
    });
    expect(opened.statusCode, opened.body).toBe(201);
    const session = dataOf(SubmissionUploadSessionSchema).parse(opened.json()).data;
    const signed = await testApp.app.inject({
      method: 'POST',
      url: `${base}/${session.id}/parts`,
      headers,
      payload: { partNumbers: [1] },
    });
    const [part] = SignedUploadUrlsSchema.parse(signed.json()).data;
    const put = await fetch(part?.url ?? '', { method: 'PUT', body: zip });
    const completed = await testApp.app.inject({
      method: 'POST',
      url: `${base}/${session.id}/complete`,
      headers,
      payload: { parts: [{ partNumber: 1, etag: put.headers.get('etag') ?? '' }] },
    });
    expect(completed.statusCode, completed.body).toBe(200);
    const newZip = dataOf(CompletedSubmissionUploadSchema).parse(completed.json()).data.fileId;

    testApp.jobs.length = 0;
    const finished = await testApp.app.inject({
      method: 'POST',
      url: `/v1/submissions/${seeded.id}/uploads-finished`,
      headers,
    });
    expect(finished.statusCode, finished.body).toBe(200);
    expect(dataOf(SubmissionStatusResultSchema).parse(finished.json()).data.status).toBe(
      'SCANNING',
    );
    const row = await submissionRow(seeded.id);
    // The new ZIP replaced the old one; only the new file is scanned, the checked icon is kept.
    expect(row.files.map((file) => file.id).sort()).toEqual([newZip, seeded.iconFileId].sort());
    expect(testApp.jobs).toEqual([
      expect.objectContaining({ name: 'scan-submission-file', payload: { fileId: newZip } }),
    ]);
    expect(row.statusHistory.at(-1)).toMatchObject({
      fromStatus: 'CHANGES_REQUESTED',
      toStatus: 'SCANNING',
    });
  });
});

// ── The private preview ──────────────────────────────────────────────────────────────────────────────

function previewCheck(url: string, change: Record<string, string> = {}, app = testApp) {
  const parsed = new URL(url);
  const [, token = '', buildId = '', ...path] = parsed.pathname.split('/');
  const key = parsed.hostname.replace(/^preview-/u, '').split('.')[0] ?? '';
  return app.app.inject({
    method: 'GET',
    url: '/internal/preview-check',
    headers: {
      'x-internal-secret': TEST_INTERNAL_SECRET,
      'x-zappyo-host': parsed.hostname,
      'x-zappyo-game-key': key,
      'x-zappyo-build-id': buildId,
      'x-zappyo-file-path': path.join('/'),
      'x-zappyo-preview-token': token,
      ...change,
    },
  });
}

async function previewUrl(submissionId: string, app = testApp): Promise<string> {
  const response = await adminRequest(
    reviewer,
    'POST',
    `/v1/admin/submissions/${submissionId}/preview-token`,
    undefined,
    app,
  );
  expect(response.statusCode, response.body).toBe(200);
  return dataOf(PreviewTokenSchema).parse(response.json()).data.url;
}

describe('the private preview', () => {
  it('works only for the submission’s own build, served from its submissions/ folder', async () => {
    const seeded = await seedSubmission('PENDING_REVIEW');
    const url = await previewUrl(seeded.id);
    const parsed = new URL(url);
    expect(parsed.hostname).toBe(`preview-${seeded.previewKey}.${DOMAIN}`);
    expect(await auditActions(seeded.id)).toContain('submissions.preview_issued');

    const allowed = await previewCheck(url);
    expect(allowed.statusCode, allowed.body).toBe(204);
    expect(allowed.headers[GAME_CHECK_RESPONSE_HEADERS.previewPrefix]).toBe(
      `submissions/${seeded.id}/builds/${seeded.previewBuildId}`,
    );
    expect(String(allowed.headers[GAME_CHECK_RESPONSE_HEADERS.contentSecurityPolicy])).toContain(
      `frame-ancestors ${TEST_ADMIN_ORIGIN}`,
    );

    // Another build, another preview host or another submission's key: refused.
    expect((await previewCheck(url, { 'x-zappyo-build-id': await newId() })).statusCode).toBe(403);
    const other = await seedSubmission('PENDING_REVIEW');
    expect(
      (
        await previewCheck(url, {
          'x-zappyo-game-key': other.previewKey,
          'x-zappyo-host': `preview-${other.previewKey}.${DOMAIN}`,
        })
      ).statusCode,
    ).toBe(403);
    // The game host never accepts a preview token.
    expect(
      (
        await testApp.app.inject({
          method: 'GET',
          url: '/internal/game-origin-check',
          headers: {
            'x-internal-secret': TEST_INTERNAL_SECRET,
            'x-zappyo-host': `${seeded.previewKey}.${DOMAIN}`,
            'x-zappyo-game-key': seeded.previewKey,
            'x-zappyo-build-id': seeded.previewBuildId,
            'x-zappyo-file-path': 'index.html',
          },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('gives no preview for a flagged file or a rejected submission', async () => {
    const flagged = await seedSubmission('PENDING_REVIEW', { zipScan: 'UNSAFE' });
    const refused = await adminRequest(
      reviewer,
      'POST',
      `/v1/admin/submissions/${flagged.id}/preview-token`,
    );
    expect(refused.statusCode).toBe(409);

    const seeded = await seedSubmission('PENDING_REVIEW');
    const url = await previewUrl(seeded.id);
    await adminRequest(reviewer, 'POST', `/v1/admin/submissions/${seeded.id}/reject`, {
      reason: 'Not ours to publish.',
    });
    expect((await previewCheck(url)).statusCode).toBe(403);
    // And a file flagged after the token was issued.
    const later = await seedSubmission('PENDING_REVIEW');
    const laterUrl = await previewUrl(later.id);
    await database.client.submissionFile.update({
      where: { id: later.zipFileId },
      data: { scanStatus: 'UNSAFE' },
    });
    expect((await previewCheck(laterUrl)).statusCode).toBe(403);
  });

  it('refuses an expired token', async () => {
    const clock = createManualClock(new Date());
    const timedApp = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      clock,
    });
    try {
      const seeded = await seedSubmission('PENDING_REVIEW');
      const url = await previewUrl(seeded.id, timedApp);
      expect((await previewCheck(url, {}, timedApp)).statusCode).toBe(204);
      clock.advance(901_000);
      expect((await previewCheck(url, {}, timedApp)).statusCode).toBe(403);
    } finally {
      await timedApp.close();
    }
  });
});

// ── Conversion ───────────────────────────────────────────────────────────────────────────────────────

describe('convert', () => {
  it('needs games.create and an approved submission', async () => {
    const approved = await seedSubmission('APPROVED');
    const noCreate = await adminRequest(
      reviewer,
      'POST',
      `/v1/admin/submissions/${approved.id}/convert`,
    );
    expect(noCreate.statusCode).toBe(403);
    const pending = await seedSubmission('PENDING_REVIEW');
    const notApproved = await adminRequest(
      superAdmin,
      'POST',
      `/v1/admin/submissions/${pending.id}/convert`,
    );
    expect(notApproved.statusCode).toBe(409);
    expect(errorOf(notApproved).code).toBe('SUBMISSION_STATUS_CHANGED');
    expect(await database.client.game.count({ where: { sourceSubmissionId: pending.id } })).toBe(0);
  });

  it('makes exactly one draft game with its first build and media, once, and never public', async () => {
    const seeded = await seedSubmission('APPROVED', { developerName: 'Owl Games' });
    const response = await adminRequest(
      superAdmin,
      'POST',
      `/v1/admin/submissions/${seeded.id}/convert`,
    );
    expect(response.statusCode, response.body).toBe(201);
    const converted = dataOf(ConvertedSubmissionSchema).parse(response.json()).data;
    expect(converted.status).toBe('CONVERTED_TO_DRAFT');

    const games = await database.client.game.findMany({
      where: { sourceSubmissionId: seeded.id },
      include: { runtimeConfig: true, media: true, builds: true },
    });
    expect(games).toHaveLength(1);
    const [game] = games;
    expect(game).toMatchObject({
      id: converted.gameId,
      status: 'DRAFT',
      developerId: seeded.developerId,
      integrationMethod: 'ZIP_UPLOAD',
      isAdsEnabled: true,
    });
    expect(game?.title).toBe(seeded.title);
    expect(game?.runtimeConfig?.sdkCapabilities).toEqual(['LIFECYCLE']);
    expect(game?.runtimeConfig?.aspectRatio).toBe('4:3');
    expect(game?.builds).toEqual([
      expect.objectContaining({
        id: converted.buildId,
        status: 'QUEUED',
        uploadSessionId: seeded.zipSessionId,
      }),
    ]);
    expect(game?.media.map((item) => item.role)).toEqual(['ICON']);
    expect(testApp.jobs.map((job) => job.name).sort()).toEqual(['process-build', 'process-image']);
    expect(await auditActions(seeded.id)).toContain('submissions.converted');
    const row = await submissionRow(seeded.id);
    expect(row.convertedGameId).toBe(converted.gameId);
    // The admin game names its submission, for the editor's banner (P6-AD-05).
    const adminGame = await adminRequest(superAdmin, 'GET', `/v1/admin/games/${converted.gameId}`);
    expect(dataOf(AdminGameSchema).parse(adminGame.json()).data.sourceSubmissionId).toBe(seeded.id);
    // The preview files are gone; the ZIP upload stays for process-build.
    expect(
      await storage.headObject('quarantine', storageKeys.uploadArchive(seeded.zipSessionId)),
    ).not.toBeNull();
    expect(
      await storage.headObject(
        'games',
        storageKeys.submissionBuildFile(seeded.id, seeded.previewBuildId, 'index.html'),
      ),
    ).toBeNull();

    // Only once.
    const again = await adminRequest(
      superAdmin,
      'POST',
      `/v1/admin/submissions/${seeded.id}/convert`,
    );
    expect(again.statusCode).toBe(409);
    expect(await database.client.game.count({ where: { sourceSubmissionId: seeded.id } })).toBe(1);

    // Not public, and the Phase 2 publish rules still apply: the build is not ready.
    const slug = game?.slug ?? '';
    expect((await testApp.app.inject({ url: `/v1/games/${slug}` })).statusCode).toBe(404);
    const publish = await adminRequest(
      superAdmin,
      'POST',
      `/v1/admin/games/${converted.gameId}/publish`,
    );
    expect(publish.statusCode).toBe(422);
    expect(errorOf(publish).code).toBe('GAME_NOT_READY');
  });

  it('keeps ads off for a game that declares its own ads or SDKs', async () => {
    const seeded = await seedSubmission('APPROVED', {
      thirdPartySdkDetails: 'Uses GameDistribution ads.',
    });
    const response = await adminRequest(
      superAdmin,
      'POST',
      `/v1/admin/submissions/${seeded.id}/convert`,
    );
    expect(response.statusCode, response.body).toBe(201);
    const game = await database.client.game.findFirstOrThrow({
      where: { sourceSubmissionId: seeded.id },
    });
    expect(game.isAdsEnabled).toBe(false);
  });
});

// ── The worker's routes ──────────────────────────────────────────────────────────────────────────────

describe('POST /internal/submissions/{id}/scan-finished', () => {
  function finish(submissionId: string, secret: string | null = TEST_INTERNAL_SECRET) {
    return testApp.app.inject({
      method: 'POST',
      url: `/internal/submissions/${submissionId}/scan-finished`,
      headers: secret === null ? {} : { 'x-internal-secret': secret },
    });
  }

  it('moves a clean submission to PENDING_REVIEW once, and emails staff once', async () => {
    const seeded = await seedSubmission('SCANNING');
    expect((await finish(seeded.id, null)).statusCode).toBe(403);
    const response = await finish(seeded.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(dataOf(SubmissionScanFinishedSchema).parse(response.json()).data.status).toBe(
      'PENDING_REVIEW',
    );
    expect(emailsOf('staff-new-submission')).toEqual([expect.objectContaining({ to: STAFF })]);
    await finish(seeded.id);
    expect(emailsOf('staff-new-submission')).toHaveLength(1);
    expect(testApp.emails.filter((email) => email.to === seeded.developerEmail)).toEqual([]);
  });

  it('rejects a submission with an unsafe file, emailing staff only', async () => {
    const seeded = await seedSubmission('SCANNING', { zipScan: 'UNSAFE' });
    const response = await finish(seeded.id);
    expect(dataOf(SubmissionScanFinishedSchema).parse(response.json()).data.status).toBe(
      'REJECTED',
    );
    const row = await submissionRow(seeded.id);
    expect(row.statusHistory.at(-1)).toMatchObject({
      fromStatus: 'SCANNING',
      toStatus: 'REJECTED',
      changedByAdminId: null,
    });
    expect(row.rejectionReason).not.toBe('');
    expect(emailsOf('staff-submission-auto-rejected')).toEqual([
      expect.objectContaining({ to: STAFF }),
    ]);
    expect(testApp.emails.filter((email) => email.to === seeded.developerEmail)).toEqual([]);
  });

  it('waits while a file is still being scanned', async () => {
    const seeded = await seedSubmission('SCANNING');
    await database.client.submissionFile.update({
      where: { id: seeded.iconFileId },
      data: { scanStatus: 'SCANNING' },
    });
    const response = await finish(seeded.id);
    expect(dataOf(SubmissionScanFinishedSchema).parse(response.json()).data.status).toBe(
      'SCANNING',
    );
    expect(testApp.emails).toEqual([]);
  });
});
