/**
 * P6-BE-12: the developers admin routes against a real database: the list with its counts, filters and
 * sorts, one developer's history, the edit with its audit entry, and no way to remove a developer whose
 * games are on the site.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import {
  AdminDeveloperListItemSchema,
  AdminDeveloperSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SUPER_ADMIN_ROLE_KEY,
  type AdminDeveloper,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const MISSING_ID = '0193e1c4-0000-7000-8000-000000000000';
const DetailBody = dataOf(AdminDeveloperSchema);
const ListBody = listOf(AdminDeveloperListItemSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

/** A word only this test's rows carry, so the shared database's other rows stay out of the lists. */
function marker(): string {
  return `dev${randomBytes(4).toString('hex')}`;
}

async function createDeveloper(name: string, options: { verified?: boolean } = {}) {
  return database.client.developer.create({
    data: {
      name,
      email: `${randomBytes(6).toString('hex')}@example.test`,
      isEmailVerified: options.verified ?? false,
      emailVerifiedAt: options.verified === true ? new Date() : null,
    },
  });
}

async function createSubmission(developerId: string, gameTitle: string, createdAt: Date) {
  return database.client.gameSubmission.create({
    data: {
      developerId,
      gameTitle,
      description: 'A game.',
      gameType: 'HTML5',
      hasDistributionRights: true,
      acceptedTermsAt: createdAt,
      acceptedTermsVersion: '2026-12-01',
      idempotencyKey: randomUUID(),
      status: 'PENDING_REVIEW',
      createdAt,
    },
  });
}

async function createGameOf(developerId: string) {
  const category = await database.client.category.create({
    data: { slug: `devs-${randomBytes(4).toString('hex')}`, name: 'Arcade' },
  });
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId: category.id,
    title: 'Tower Builder',
  });
  await database.client.game.update({ where: { id: game.id }, data: { developerId } });
  return game;
}

function request(method: 'GET' | 'PATCH', url: string, payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function list(query: string) {
  const response = await request('GET', `/v1/admin/developers?${query}`);
  expect(response.statusCode, response.body).toBe(200);
  return ListBody.parse(response.json());
}

async function detail(id: string): Promise<AdminDeveloper> {
  const response = await request('GET', `/v1/admin/developers/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return DetailBody.parse(response.json()).data;
}

describe('GET /v1/admin/developers', () => {
  it('lists developers with their counts and last submission, filtered and sorted', async () => {
    const word = marker();
    const busy = await createDeveloper(`Alpha ${word}`, { verified: true });
    const quiet = await createDeveloper(`beta ${word}`);
    const fresh = await createDeveloper(`Gamma ${word}`, { verified: true });
    await createSubmission(busy.id, 'First', new Date('2026-12-01T10:00:00Z'));
    await createSubmission(busy.id, 'Second', new Date('2026-12-10T10:00:00Z'));
    await createSubmission(fresh.id, 'Only', new Date('2026-12-12T10:00:00Z'));
    await createGameOf(busy.id);

    const byName = await list(`q=${word}&sort=name`);
    expect(byName.meta.total).toBe(3);
    // Sorted without regard to case.
    expect(byName.data.map((row) => row.id)).toEqual([busy.id, quiet.id, fresh.id]);
    expect(byName.data[0]).toMatchObject({
      submissionsCount: 2,
      gamesCount: 1,
      lastSubmissionAt: '2026-12-10T10:00:00.000Z',
      isEmailVerified: true,
    });
    expect(byName.data[1]).toMatchObject({
      submissionsCount: 0,
      gamesCount: 0,
      lastSubmissionAt: null,
    });

    // Newest submission first; a developer with none comes last either way.
    const latest = await list(`q=${word}&sort=-lastSubmissionAt`);
    expect(latest.data.map((row) => row.id)).toEqual([fresh.id, busy.id, quiet.id]);
    const earliest = await list(`q=${word}&sort=lastSubmissionAt`);
    expect(earliest.data.map((row) => row.id)).toEqual([busy.id, fresh.id, quiet.id]);

    const unverified = await list(`q=${word}&verified=false`);
    expect(unverified.data.map((row) => row.id)).toEqual([quiet.id]);

    const byEmail = await list(`q=${encodeURIComponent(quiet.email)}`);
    expect(byEmail.data.map((row) => row.id)).toEqual([quiet.id]);

    // `%` and `_` in the search are plain characters, not wildcards.
    expect((await list(`q=${word}%25`)).meta.total).toBe(0);
    const underscore = await createDeveloper(`Under_${word}`);
    await createDeveloper(`Underx${word}`);
    expect((await list(`q=Under_${word}`)).data.map((row) => row.id)).toEqual([underscore.id]);
  });
});

describe('GET /v1/admin/developers/{id}', () => {
  it('shows the developer’s submissions and games, newest first', async () => {
    const developer = await createDeveloper(`Studio ${marker()}`);
    const older = await createSubmission(developer.id, 'Old', new Date('2026-11-01T10:00:00Z'));
    const newer = await createSubmission(developer.id, 'New', new Date('2026-12-01T10:00:00Z'));
    const game = await createGameOf(developer.id);

    const loaded = await detail(developer.id);
    expect(loaded).toMatchObject({
      id: developer.id,
      internalNotes: '',
      emailVerifiedAt: null,
      submissionsCount: 2,
      gamesCount: 1,
      lastSubmissionAt: '2026-12-01T10:00:00.000Z',
    });
    expect(loaded.submissions.map((row) => [row.id, row.gameTitle, row.status])).toEqual([
      [newer.id, 'New', 'PENDING_REVIEW'],
      [older.id, 'Old', 'PENDING_REVIEW'],
    ]);
    expect(loaded.games).toEqual([
      { id: game.id, title: 'Tower Builder', slug: game.slug, status: 'DRAFT' },
    ]);
  });

  it('answers 404 for a developer that does not exist', async () => {
    expect((await request('GET', `/v1/admin/developers/${MISSING_ID}`)).statusCode).toBe(404);
  });
});

describe('PATCH /v1/admin/developers/{id}', () => {
  it('saves the details and notes, and audit-logs the names of the changed fields only', async () => {
    const developer = await createDeveloper(`Edit ${marker()}`);
    const loaded = await detail(developer.id);
    const response = await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      name: 'Edited Studio',
      contactName: loaded.contactName,
      website: 'https://studio.example.test',
      internalNotes: 'Fast to answer.',
      updatedAt: loaded.updatedAt,
    });
    expect(response.statusCode, response.body).toBe(200);
    const saved = DetailBody.parse(response.json()).data;
    expect(saved).toMatchObject({
      name: 'Edited Studio',
      website: 'https://studio.example.test',
      internalNotes: 'Fast to answer.',
      email: developer.email,
    });

    const logged = await database.client.auditLog.findMany({
      where: { action: 'developers.updated', entityId: developer.id },
    });
    expect(logged).toHaveLength(1);
    expect(logged[0]?.adminUserId).toBe(admin.adminUserId);
    expect(logged[0]?.details).toEqual({ changedFields: ['name', 'website', 'internalNotes'] });

    // Clearing the website is a change; sending the same values again is not.
    const cleared = await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      website: null,
      updatedAt: saved.updatedAt,
    });
    const afterClear = DetailBody.parse(cleared.json()).data;
    expect(afterClear.website).toBeNull();
    const same = await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      name: 'Edited Studio',
      updatedAt: afterClear.updatedAt,
    });
    expect(same.statusCode).toBe(200);
    expect(DetailBody.parse(same.json()).data.updatedAt).toBe(afterClear.updatedAt);
    expect(
      await database.client.auditLog.count({
        where: { action: 'developers.updated', entityId: developer.id },
      }),
    ).toBe(2);
  });

  it('refuses an edit based on an old read, an email change and a website that is not https', async () => {
    const developer = await createDeveloper(`Stale ${marker()}`);
    const loaded = await detail(developer.id);
    await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      internalNotes: 'First.',
      updatedAt: loaded.updatedAt,
    });
    const stale = await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      internalNotes: 'Second.',
      updatedAt: loaded.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(stale.json()).error.code).toBe('STALE_UPDATE');

    const email = await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      email: 'new@example.test',
      updatedAt: loaded.updatedAt,
    });
    expect(email.statusCode).toBe(400);
    const website = await request('PATCH', `/v1/admin/developers/${developer.id}`, {
      website: 'http://studio.example.test',
      updatedAt: loaded.updatedAt,
    });
    expect(website.statusCode).toBe(400);
  });
});

describe('developer permissions and removal', () => {
  it('needs submissions.view to read and submissions.review to edit', async () => {
    const developer = await createDeveloper(`Perm ${marker()}`);
    const loaded = await detail(developer.id);

    const nobody = await loginAsAdmin(database.client, { permissions: ['contact.manage'] });
    expect((await request('GET', '/v1/admin/developers', undefined, nobody)).statusCode).toBe(403);
    expect(
      (await request('GET', `/v1/admin/developers/${developer.id}`, undefined, nobody)).statusCode,
    ).toBe(403);

    const viewer = await loginAsAdmin(database.client, { permissions: ['submissions.view'] });
    expect((await request('GET', '/v1/admin/developers', undefined, viewer)).statusCode).toBe(200);
    const edit = { internalNotes: 'Viewer note.', updatedAt: loaded.updatedAt };
    expect(
      (await request('PATCH', `/v1/admin/developers/${developer.id}`, edit, viewer)).statusCode,
    ).toBe(403);

    const reviewer = await loginAsAdmin(database.client, {
      permissions: ['submissions.view', 'submissions.review'],
    });
    expect(
      (await request('PATCH', `/v1/admin/developers/${developer.id}`, edit, reviewer)).statusCode,
    ).toBe(200);
  });

  it('has no delete route, and the database keeps a developer whose games exist', async () => {
    const developer = await createDeveloper(`Kept ${marker()}`);
    await createGameOf(developer.id);
    const response = await testApp.app.inject({
      method: 'DELETE',
      url: `/v1/admin/developers/${developer.id}`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    expect(response.statusCode).toBe(404);
    await expect(
      database.client.developer.delete({ where: { id: developer.id } }),
    ).rejects.toThrow();
  });
});
