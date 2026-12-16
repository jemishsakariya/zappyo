/**
 * `GET /v1/admin/inbox-counts` against a real database: each count matches its list's default filter, and
 * an admin sees only the counts of the lists they may open.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { dataOf, InboxCountsSchema, SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const CountsBody = dataOf(InboxCountsSchema);
const INBOX_STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED'] as const;

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });

  const developer = await database.client.developer.create({
    data: { name: 'Counted Studio', email: 'counted@example.test' },
  });
  for (const status of [
    'PENDING_REVIEW',
    'PENDING_REVIEW',
    'CHANGES_REQUESTED',
    'APPROVED',
  ] as const) {
    await database.client.gameSubmission.create({
      data: {
        developerId: developer.id,
        gameTitle: 'Counted',
        description: 'A game.',
        gameType: 'HTML5',
        hasDistributionRights: true,
        acceptedTermsAt: new Date(),
        acceptedTermsVersion: '2026-12-01',
        idempotencyKey: randomUUID(),
        status,
      },
    });
  }

  // One contact message and one report in each status: two of each are open.
  const category = await database.client.category.create({
    data: { slug: `inbox-${randomBytes(4).toString('hex')}`, name: 'Arcade' },
  });
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId: category.id,
  });
  for (const status of INBOX_STATUSES) {
    await database.client.contactSubmission.create({
      data: {
        name: 'Visitor',
        email: 'visitor@example.test',
        subject: 'Hello',
        message: 'A message for the team.',
        inquiryType: 'GENERAL',
        status,
      },
    });
    await database.client.gameReport.create({
      data: { gameId: game.id, reason: 'OTHER', status },
    });
  }
});

afterAll(async () => {
  await testApp.close();
});

async function countsAs(signedIn: SignedInAdmin) {
  const response = await testApp.app.inject({
    url: '/v1/admin/inbox-counts',
    cookies: signedIn.cookies,
  });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('private, no-store');
  return CountsBody.parse(response.json()).data;
}

describe('GET /v1/admin/inbox-counts', () => {
  it('counts submissions waiting for review and open contact messages and reports', async () => {
    expect(await countsAs(admin)).toEqual({
      submissionsPendingReview: 2,
      contactOpen: 2,
      gameReportsOpen: 2,
    });
  });

  it('leaves out each count the admin may not see', async () => {
    const reviewer = await loginAsAdmin(database.client, { permissions: ['submissions.view'] });
    expect(await countsAs(reviewer)).toEqual({
      submissionsPendingReview: 2,
      contactOpen: null,
      gameReportsOpen: null,
    });

    const support = await loginAsAdmin(database.client, {
      permissions: ['contact.manage', 'reports.manage'],
    });
    expect(await countsAs(support)).toEqual({
      submissionsPendingReview: null,
      contactOpen: 2,
      gameReportsOpen: 2,
    });

    const editor = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    expect(await countsAs(editor)).toEqual({
      submissionsPendingReview: null,
      contactOpen: null,
      gameReportsOpen: null,
    });
  });

  it('needs a signed-in admin', async () => {
    const response = await testApp.app.inject({ url: '/v1/admin/inbox-counts' });
    expect(response.statusCode).toBe(401);
  });
});
