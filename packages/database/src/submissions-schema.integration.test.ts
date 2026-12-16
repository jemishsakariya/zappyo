/**
 * P6-BE-01: the constraints of the developer, submission, contact and game report tables
 * (kyp/backend/database-design.md sections 6 and 7, decision 0028 section 2). Each test builds its own rows
 * with unique keys, so the tests do not depend on each other.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from './client.js';
import { isUniqueConstraintError } from './errors.js';
import { createIsolatedDatabase, type IsolatedDatabase } from './testing/index.js';

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

function unique(): string {
  return randomBytes(6).toString('hex');
}

/** Wait for a promise to fail and return the error, so the test can look at it. */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the database to refuse the change, but it was accepted.');
}

async function createDeveloper(email = `dev-${unique()}@example.com`) {
  return database.developer.create({ data: { name: 'Tiny Owl Games', email } });
}

async function createSubmission(developerId: string, idempotencyKey = randomUUID()) {
  return database.gameSubmission.create({
    data: {
      developerId,
      gameTitle: 'Owl Run',
      description: 'A small runner game about an owl.',
      gameType: 'HTML5',
      hasDistributionRights: true,
      acceptedTermsAt: new Date(),
      acceptedTermsVersion: 'developer-terms@r1',
      idempotencyKey,
    },
  });
}

async function createAdmin() {
  return database.adminUser.create({
    data: { email: `admin-${unique()}@zappyo.test`, displayName: 'Reviewer', passwordHash: 'x' },
  });
}

describe('developers', () => {
  it('store emails lowercase only, so the unique index ignores case', async () => {
    const email = `owl-${unique()}@example.com`;
    await createDeveloper(email);

    expect(isUniqueConstraintError(await failureOf(createDeveloper(email)))).toBe(true);
    const upperCase = await failureOf(createDeveloper(email.toUpperCase()));
    expect(String(upperCase)).toContain('developers_email_lowercase_check');
  });

  it('allow the address again once the first developer is soft-deleted', async () => {
    const email = `again-${unique()}@example.com`;
    const first = await createDeveloper(email);
    await database.developer.update({ where: { id: first.id }, data: { deletedAt: new Date() } });

    const second = await createDeveloper(email);
    expect(second.email).toBe(email);
  });

  it('cannot be deleted while a submission or a game points at them', async () => {
    const developer = await createDeveloper();
    await createSubmission(developer.id);

    await expect(database.developer.delete({ where: { id: developer.id } })).rejects.toThrow();

    const other = await createDeveloper();
    await database.game.create({
      data: {
        gameKey: `g${unique()}`,
        slug: `game-${unique()}`,
        title: 'Converted',
        integrationMethod: 'ZIP_UPLOAD',
        developerId: other.id,
      },
    });
    await expect(database.developer.delete({ where: { id: other.id } })).rejects.toThrow();
  });
});

describe('game submissions', () => {
  it('refuse a second submission with the same idempotency key', async () => {
    const developer = await createDeveloper();
    const key = randomUUID();
    await createSubmission(developer.id, key);

    expect(isUniqueConstraintError(await failureOf(createSubmission(developer.id, key)))).toBe(
      true,
    );
  });

  it('start as PENDING_EMAIL_VERIFICATION and refuse a preview key that is not game-key shaped', async () => {
    const developer = await createDeveloper();
    const submission = await createSubmission(developer.id);
    expect(submission.status).toBe('PENDING_EMAIL_VERIFICATION');

    const error = await failureOf(
      database.gameSubmission.update({
        where: { id: submission.id },
        data: { previewKey: 'Not-A-Key' },
      }),
    );
    expect(String(error)).toContain('game_submissions_preview_key_format_check');
  });

  it('cannot be marked a duplicate of itself', async () => {
    const developer = await createDeveloper();
    const submission = await createSubmission(developer.id);

    const error = await failureOf(
      database.gameSubmission.update({
        where: { id: submission.id },
        data: { duplicateOfSubmissionId: submission.id },
      }),
    );
    expect(String(error)).toContain('game_submissions_not_own_duplicate_check');
  });
});

describe('append-only history', () => {
  it('refuses to change a status history row but lets it be deleted', async () => {
    const developer = await createDeveloper();
    const submission = await createSubmission(developer.id);
    const row = await database.submissionStatusHistory.create({
      data: { submissionId: submission.id, toStatus: 'PENDING_EMAIL_VERIFICATION' },
    });

    const error = await failureOf(
      database.submissionStatusHistory.update({
        where: { id: row.id },
        data: { reason: 'rewritten' },
      }),
    );
    expect(String(error)).toContain('are never changed');

    await database.submissionStatusHistory.delete({ where: { id: row.id } });
    expect(await database.submissionStatusHistory.count({ where: { id: row.id } })).toBe(0);
  });

  it('refuses to change review, contact and report events', async () => {
    const admin = await createAdmin();
    const developer = await createDeveloper();
    const submission = await createSubmission(developer.id);
    const review = await database.submissionReview.create({
      data: {
        submissionId: submission.id,
        adminUserId: admin.id,
        kind: 'NOTE',
        message: 'Looks fine.',
      },
    });
    const contact = await database.contactSubmission.create({
      data: {
        name: 'Asha',
        email: 'asha@example.com',
        subject: 'Hello',
        message: 'A question.',
        inquiryType: 'GENERAL',
        events: { create: { kind: 'NOTE', message: 'Called back.', adminUserId: admin.id } },
      },
      include: { events: true },
    });
    const game = await database.game.create({
      data: {
        gameKey: `g${unique()}`,
        slug: `game-${unique()}`,
        title: 'Reported',
        integrationMethod: 'ZIP_UPLOAD',
      },
    });
    const report = await database.gameReport.create({
      data: {
        gameId: game.id,
        reason: 'NOT_LOADING',
        events: { create: { kind: 'STATUS', fromValue: 'NEW', toValue: 'IN_PROGRESS' } },
      },
      include: { events: true },
    });

    const changes = [
      database.submissionReview.update({ where: { id: review.id }, data: { message: 'changed' } }),
      database.contactSubmissionEvent.update({
        where: { id: contact.events[0]?.id ?? '' },
        data: { message: 'changed' },
      }),
      database.gameReportEvent.update({
        where: { id: report.events[0]?.id ?? '' },
        data: { message: 'changed' },
      }),
    ];
    for (const change of changes) {
      expect(String(await failureOf(change))).toContain('are never changed');
    }

    // The item itself can change; deleting it removes its events with it.
    await database.gameReport.update({ where: { id: report.id }, data: { status: 'IN_PROGRESS' } });
    await database.gameReport.delete({ where: { id: report.id } });
    expect(await database.gameReportEvent.count({ where: { gameReportId: report.id } })).toBe(0);
  });
});

describe('upload sessions', () => {
  it('belong to exactly one owner: an admin or a submission', async () => {
    const developer = await createDeveloper();
    const submission = await createSubmission(developer.id);
    const admin = await createAdmin();
    const session = {
      purpose: 'SUBMISSION_FILE' as const,
      kind: 'SINGLE_FILE' as const,
      storageKey: `uploads/${unique()}`,
      fileName: 'game.zip',
      declaredSizeBytes: 10n,
      expiresAt: new Date(Date.now() + 60_000),
    };

    const owned = await database.uploadSession.create({
      data: { ...session, submissionId: submission.id, submissionFileRole: 'GAME_ZIP' },
    });
    expect(owned.submissionId).toBe(submission.id);

    expect(String(await failureOf(database.uploadSession.create({ data: session })))).toContain(
      'upload_sessions_one_owner_check',
    );
    // A submission's upload says which file it carries, and an admin's upload never does.
    expect(
      String(
        await failureOf(
          database.uploadSession.create({
            data: { ...session, storageKey: `uploads/${unique()}`, submissionId: submission.id },
          }),
        ),
      ),
    ).toContain('upload_sessions_submission_role_check');
    expect(
      String(
        await failureOf(
          database.uploadSession.create({
            data: {
              ...session,
              storageKey: `uploads/${unique()}`,
              createdByAdminId: admin.id,
              submissionFileRole: 'ICON',
            },
          }),
        ),
      ),
    ).toContain('upload_sessions_submission_role_check');
    expect(
      String(
        await failureOf(
          database.uploadSession.create({
            data: {
              ...session,
              storageKey: `uploads/${unique()}`,
              submissionId: submission.id,
              submissionFileRole: 'GAME_ZIP',
              createdByAdminId: admin.id,
            },
          }),
        ),
      ),
    ).toContain('upload_sessions_one_owner_check');
  });
});
