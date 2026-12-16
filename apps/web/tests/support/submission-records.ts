/**
 * Developer submissions written straight to PostgreSQL for the verify and status pages (P6-FE-05,
 * P6-FE-09), as the API leaves them: a developer, a submission in any status with its history, and its
 * emailed tokens (32 random bytes in base64url; only the SHA-256 is stored, as the API does). Also reads
 * what the form created, and deletes every submission of the test addresses (tokens, files, history and
 * reviews go with them). Files uploaded to storage stay in the quarantine bucket.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { withClient } from './database';

export type SubmissionStatus =
  | 'PENDING_EMAIL_VERIFICATION'
  | 'AWAITING_FILES'
  | 'SCANNING'
  | 'PENDING_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

/** A token of the kind the emails carry. */
export type TokenState = 'valid' | 'used' | 'expired';

export type SeededFile = {
  role: 'GAME_ZIP' | 'ICON' | 'SCREENSHOT';
  fileName: string;
  sizeBytes: number;
};

export type SubmissionSeed = {
  email: string;
  gameTitle: string;
  status: SubmissionStatus;
  /** The statuses it went through before `status`, oldest first. */
  history?: readonly SubmissionStatus[];
  gameType?: string;
  /** An `EMAIL_VERIFY` token in this state. */
  verifyToken?: TokenState;
  /** A `STATUS` token in this state. */
  statusToken?: TokenState;
  /** The reviewer's message, as a `REQUEST_CHANGES` review. */
  changeRequest?: string;
  rejectionReason?: string;
  /** File rows only: nothing is in storage. */
  files?: readonly SeededFile[];
};

export type SeededSubmission = {
  submissionId: string;
  /** Set when the seed asked for one. */
  verifyToken: string | null;
  statusToken: string | null;
};

const HOUR_MS = 60 * 60 * 1000;

function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: createHash('sha256').update(token).digest('hex') };
}

export async function seedSubmission(seed: SubmissionSeed): Promise<SeededSubmission> {
  return withClient(async (client) => {
    const developer = await client.query<{ id: string }>(
      `insert into developers (id, name, contact_name, email, is_email_verified, updated_at)
       values (uuidv7(), 'Test Studio', 'Test Contact', $1, $2, now()) returning id`,
      [seed.email, seed.status !== 'PENDING_EMAIL_VERIFICATION'],
    );
    const submission = await client.query<{ id: string }>(
      `insert into game_submissions (id, developer_id, status, game_title, description, game_type,
                                     supported_devices, has_distribution_rights, accepted_terms_at,
                                     accepted_terms_version, email_verified_at, rejection_reason,
                                     idempotency_key, expires_at, updated_at)
       values (uuidv7(), $1, $2, $3, 'A game made for a browser test.', $4, '{DESKTOP}', true, now(),
               'developer-terms@r1', $5, $6, $7, now() + interval '3 days', now())
       returning id`,
      [
        developer.rows[0]?.id,
        seed.status,
        seed.gameTitle,
        seed.gameType ?? 'HTML5',
        seed.status === 'PENDING_EMAIL_VERIFICATION' ? null : new Date(),
        seed.rejectionReason ?? null,
        randomUUID(),
      ],
    );
    const submissionId = submission.rows[0]?.id ?? '';
    const statuses = [...(seed.history ?? []), seed.status];
    for (const [index, status] of statuses.entries()) {
      await client.query(
        `insert into submission_status_history (id, submission_id, from_status, to_status, created_at)
         values (uuidv7(), $1, $2, $3, now() - make_interval(mins => $4))`,
        [submissionId, index === 0 ? null : statuses[index - 1], status, statuses.length - index],
      );
    }
    for (const [index, file] of (seed.files ?? []).entries()) {
      await client.query(
        `insert into submission_files (id, submission_id, role, storage_key, file_name, size_bytes,
                                       sort_order, scan_status, updated_at)
         values (uuidv7(), $1, $2, $3, $4, $5, $6, 'CLEAN', now())`,
        [
          submissionId,
          file.role,
          `submissions/${submissionId}/test/${String(index)}`,
          file.fileName,
          file.sizeBytes,
          index,
        ],
      );
    }
    if (seed.changeRequest !== undefined) {
      const admin = await client.query<{ id: string }>(
        `select id from admin_users order by created_at limit 1`,
      );
      await client.query(
        `insert into submission_reviews (id, submission_id, admin_user_id, kind, message, is_internal)
         values (uuidv7(), $1, $2, 'REQUEST_CHANGES', $3, false)`,
        [submissionId, admin.rows[0]?.id, seed.changeRequest],
      );
    }
    const issue = async (
      purpose: string,
      state: TokenState | undefined,
    ): Promise<string | null> => {
      if (state === undefined) {
        return null;
      }
      const { token, hash } = newToken();
      const expiresAt = new Date(Date.now() + (state === 'expired' ? -HOUR_MS : 24 * HOUR_MS));
      await client.query(
        `insert into submission_tokens (id, submission_id, purpose, token_hash, expires_at, used_at,
                                        updated_at)
         values (uuidv7(), $1, $2, $3, $4, $5, now())`,
        [submissionId, purpose, hash, expiresAt, state === 'used' ? new Date() : null],
      );
      return token;
    };
    return {
      submissionId,
      verifyToken: await issue('EMAIL_VERIFY', seed.verifyToken),
      statusToken: await issue('STATUS', seed.statusToken),
    };
  });
}

/**
 * A new working token of this kind for a submission the form created, as the API makes for its emails.
 * The test opens the emailed page with it instead of reading the email.
 */
export async function issueToken(
  submissionId: string,
  purpose: 'EMAIL_VERIFY' | 'STATUS',
): Promise<string> {
  const { token, hash } = newToken();
  await withClient((client) =>
    client.query(
      `insert into submission_tokens (id, submission_id, purpose, token_hash, expires_at, updated_at)
       values (uuidv7(), $1, $2, $3, now() + interval '1 day', now())`,
      [submissionId, purpose, hash],
    ),
  );
  return token;
}

export type StoredSubmission = {
  id: string;
  status: string;
  game_title: string;
  accepted_terms_version: string;
  files: string[];
};

/** The submissions sent from this address, oldest first, with their files' roles. */
export async function submissionsFrom(email: string): Promise<StoredSubmission[]> {
  return withClient(async (client) => {
    const result = await client.query<StoredSubmission>(
      `select s.id, s.status::text as status, s.game_title, s.accepted_terms_version,
              coalesce(array_agg(f.role::text order by f.role, f.file_name)
                         filter (where f.id is not null), '{}') as files
       from game_submissions s
       join developers d on d.id = s.developer_id
       left join submission_files f on f.submission_id = s.id
       where d.email = $1
       group by s.id
       order by s.created_at`,
      [email],
    );
    return result.rows;
  });
}

/** How many `EMAIL_VERIFY` tokens the submission has: a resend adds one. */
export async function verifyTokenCount(submissionId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ total: string }>(
      `select count(*) as total from submission_tokens
       where submission_id = $1 and purpose = 'EMAIL_VERIFY'`,
      [submissionId],
    );
    return Number(result.rows[0]?.total ?? 0);
  });
}

/** Deletes every submission and developer of these addresses. */
export async function removeSubmissionsOf(emails: readonly string[]): Promise<void> {
  if (emails.length === 0) {
    return;
  }
  await withClient(async (client) => {
    await client.query(
      `delete from game_submissions
       where developer_id in (select id from developers where email = any($1::text[]))`,
      [emails],
    );
    await client.query(`delete from developers where email = any($1::text[])`, [emails]);
  });
}
