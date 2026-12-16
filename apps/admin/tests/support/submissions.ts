/**
 * Developer submissions in browser tests (P6-AD-02 to P6-AD-05, P6-AD-09). A submission is made the way a
 * developer makes one, from the point the form has been sent: the test writes the developer, the
 * submission waiting for its email check and the two tokens the form gives (an upload token and the
 * emailed link's token, stored as SHA-256 hashes like the API stores them), then uses the real public
 * routes: each file is uploaded through an upload session and a signed `PUT` to storage, the email is
 * confirmed with the link's token, and the files are finished. The real worker then scans every file and
 * builds the private preview, and the API moves the submission to `PENDING_REVIEW` (or `REJECTED` for an
 * unsafe archive). Writing the first rows directly keeps the test away from the global "submissions open"
 * setting and the published terms page, which other tests share.
 *
 * A decision's email is read from the queued `send-email` job and, when the worker sends through SMTP, from
 * the mail catcher (Mailpit, `MAILPIT_URL` or its docker-compose address). Everything a test made is deleted when
 * it ends: the submission's files, tokens, reviews and history go with it; its stored files stay in the
 * quarantine bucket until the retention job deletes them, like any rejected submission's.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { expect } from '@playwright/test';
import {
  SUBMISSION_TOKEN_HEADER,
  SignedUploadUrlsSchema,
  SubmissionUploadSessionSchema,
  type SubmissionStatus,
} from '@zappyo/validation';
import { Redis } from 'ioredis';
import pg from 'pg';
import { z } from 'zod';

import { optionalEnv, requiredEnv } from './test-env';
import { API_TEST_URL } from './test-servers';

/** The worker scans the ZIP, unpacks the preview and checks each image; on a busy machine that takes a while. */
export const SCANNED_TIMEOUT_MS = 120_000;

export type TestSubmissionFile =
  | { role: 'GAME_ZIP'; fileName: string; bytes: Buffer }
  | { role: 'ICON' | 'SCREENSHOT'; fileName: string; bytes: Buffer; mimeType: 'image/png' };

export type TestSubmissionDetails = {
  gameTitle: string;
  developerName: string;
  email: string;
  description: string;
  controls?: string;
  thirdPartySdkDetails?: string;
};

export type TestSubmission = { id: string; developerId: string; status: SubmissionStatus };

async function withClient<Result>(run: (client: pg.Client) => Promise<Result>): Promise<Result> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Clears the per-address limits of the upload and status routes: every test comes from one address. */
async function resetSubmissionLimits(): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    for (const bucket of ['submission-upload', 'submission-status']) {
      let cursor = '0';
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', `*:rl:${bucket}:*`, 'COUNT', 200);
        cursor = next;
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      } while (cursor !== '0');
    }
  } finally {
    redis.disconnect();
  }
}

/** A developer token, as the API makes them: 32 random bytes in base64url, stored as its SHA-256. */
function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: createHash('sha256').update(token).digest('hex') };
}

/** The developer, the submission waiting for its email check, and its upload and email tokens. */
async function insertSentForm(
  details: TestSubmissionDetails,
): Promise<{ id: string; developerId: string; uploadToken: string; verifyToken: string }> {
  const upload = newToken();
  const verify = newToken();
  return withClient(async (client) => {
    await client.query('begin');
    try {
      // Ids are UUID v7, like the ones the API creates.
      const developer = await client.query<{ id: string }>(
        `insert into developers (id, name, contact_name, email, website, updated_at)
         values (uuidv7(), $1, 'Test Contact', $2, 'https://studio.example.test', now())
         returning id`,
        [details.developerName, details.email],
      );
      const developerId = developer.rows[0]?.id ?? '';
      const submission = await client.query<{ id: string }>(
        `insert into game_submissions (id, developer_id, status, game_title, description, game_type,
                                       proposed_categories, supported_devices, controls, license_info,
                                       third_party_sdk_details, has_distribution_rights,
                                       accepted_terms_at, accepted_terms_version, idempotency_key,
                                       updated_at)
         values (uuidv7(), $1, 'PENDING_EMAIL_VERIFICATION', $2, $3, 'HTML5', '{Arcade}',
                 '{DESKTOP,PHONE}', $4, 'All art is our own.', $5, true, now(),
                 'developer-terms@r1', $6, now())
         returning id`,
        [
          developerId,
          details.gameTitle,
          details.description,
          details.controls ?? 'Arrow keys to move.',
          details.thirdPartySdkDetails ?? '',
          randomUUID(),
        ],
      );
      const id = submission.rows[0]?.id ?? '';
      await client.query(
        `insert into submission_status_history (id, submission_id, from_status, to_status)
         values (uuidv7(), $1, null, 'PENDING_EMAIL_VERIFICATION')`,
        [id],
      );
      for (const [purpose, token] of [
        ['UPLOAD', upload],
        ['EMAIL_VERIFY', verify],
      ] as const) {
        await client.query(
          `insert into submission_tokens (id, submission_id, purpose, token_hash, expires_at, updated_at)
           values (uuidv7(), $1, $2, $3, now() + interval '1 day', now())`,
          [id, purpose, token.hash],
        );
      }
      await client.query('commit');
      return { id, developerId, uploadToken: upload.token, verifyToken: verify.token };
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  });
}

/** A public `POST` as the website's upload adapter sends it: from the website's origin. */
async function postPublic(
  path: string,
  body: Record<string, unknown> | null,
  uploadToken: string | null,
): Promise<unknown> {
  const response = await fetch(`${API_TEST_URL}${path}`, {
    method: 'POST',
    headers: {
      origin: requiredEnv('WEB_ORIGIN'),
      ...(body === null ? {} : { 'content-type': 'application/json' }),
      ...(uploadToken === null ? {} : { [SUBMISSION_TOKEN_HEADER]: uploadToken }),
    },
    ...(body === null ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  expect(response.ok, `${path}: ${text}`).toBe(true);
  return text === '' ? null : JSON.parse(text);
}

const SessionBodySchema = z.object({ data: SubmissionUploadSessionSchema });

/** Uploads one file in one part, as the website does for a small file. */
async function uploadFile(
  submissionId: string,
  uploadToken: string,
  file: TestSubmissionFile,
): Promise<void> {
  const base = `/v1/submissions/${submissionId}/upload-sessions`;
  const session = SessionBodySchema.parse(
    await postPublic(
      base,
      {
        role: file.role,
        fileName: file.fileName,
        sizeBytes: file.bytes.length,
        ...(file.role === 'GAME_ZIP' ? {} : { mimeType: file.mimeType }),
      },
      uploadToken,
    ),
  ).data;
  expect(session.partCount).toBe(1);
  const [part] = SignedUploadUrlsSchema.parse(
    await postPublic(`${base}/${session.id}/parts`, { partNumbers: [1] }, uploadToken),
  ).data;
  const put = await fetch(part?.url ?? '', { method: 'PUT', body: new Uint8Array(file.bytes) });
  expect(put.status, `storing ${file.fileName}`).toBe(200);
  await postPublic(
    `${base}/${session.id}/complete`,
    { parts: [{ partNumber: 1, etag: put.headers.get('etag') ?? '' }] },
    uploadToken,
  );
}

/** The submission's status now. */
export async function submissionStatusOf(submissionId: string): Promise<SubmissionStatus> {
  const status = await withClient(async (client) => {
    const result = await client.query<{ status: string }>(
      'select status from game_submissions where id = $1',
      [submissionId],
    );
    return result.rows[0]?.status ?? '';
  });
  return z
    .enum([
      'PENDING_EMAIL_VERIFICATION',
      'AWAITING_FILES',
      'SCANNING',
      'PENDING_REVIEW',
      'CHANGES_REQUESTED',
      'APPROVED',
      'REJECTED',
      'EXPIRED',
      'CONVERTED_TO_DRAFT',
    ])
    .parse(status);
}

/**
 * Sends a submission with these files, confirms its email, finishes the files and waits for the worker's
 * scan to end: `PENDING_REVIEW` when every file is safe, `REJECTED` when the scan refused one.
 */
export async function sendTestSubmission(
  details: TestSubmissionDetails,
  files: readonly TestSubmissionFile[],
): Promise<TestSubmission> {
  await resetSubmissionLimits();
  const sent = await insertSentForm(details);
  for (const file of files) {
    await uploadFile(sent.id, sent.uploadToken, file);
  }
  await postPublic('/v1/submissions/verify-email', { token: sent.verifyToken }, null);
  await postPublic(`/v1/submissions/${sent.id}/uploads-finished`, null, sent.uploadToken);
  await expect
    .poll(() => submissionStatusOf(sent.id), { timeout: SCANNED_TIMEOUT_MS, intervals: [1_000] })
    .not.toMatch(/^(PENDING_EMAIL_VERIFICATION|AWAITING_FILES|SCANNING)$/);
  return { id: sent.id, developerId: sent.developerId, status: await submissionStatusOf(sent.id) };
}

/**
 * Deletes the submission and its developer (files, uploads, tokens, reviews and history go with the
 * submission). A game converted from it keeps existing, without its developer and the link from its first
 * build to the upload; the test moves it to the bin itself.
 */
export async function deleteTestSubmission(submission: TestSubmission): Promise<void> {
  await withClient(async (client) => {
    await client.query('update games set developer_id = null where developer_id = $1', [
      submission.developerId,
    ]);
    // A converted game's first build points at the submission's upload (decision 0028 section 5): the
    // link goes first, or the upload could not be deleted with the submission.
    await client.query(
      `update game_builds set upload_session_id = null
       where upload_session_id in (
         select sessions.id from upload_sessions sessions
         join game_submissions submissions on submissions.id = sessions.submission_id
         where submissions.developer_id = $1)`,
      [submission.developerId],
    );
    await client.query('delete from game_submissions where developer_id = $1', [
      submission.developerId,
    ]);
    await client.query('delete from developers where id = $1', [submission.developerId]);
  });
}

const MailpitSearchSchema = z.object({
  messages: z.array(z.object({ ID: z.string(), Subject: z.string() })),
});
const MailpitMessageSchema = z.object({ Subject: z.string(), Text: z.string() });

/** Mailpit's address in docker-compose.yml, when the .env does not name one (.env.example). */
const DEFAULT_MAILPIT_URL = 'http://127.0.0.1:8025';

/** The newest caught email to this address whose subject contains `subject`, or `null`. */
async function caughtEmail(
  to: string,
  subject: string,
): Promise<{ subject: string; text: string } | null> {
  const base = optionalEnv('MAILPIT_URL') ?? DEFAULT_MAILPIT_URL;
  const search = await fetch(
    `${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=20`,
  );
  if (!search.ok) {
    return null;
  }
  const found = MailpitSearchSchema.parse(await search.json()).messages.find((message) =>
    message.Subject.includes(subject),
  );
  if (found === undefined) {
    return null;
  }
  const message = MailpitMessageSchema.parse(
    await (await fetch(`${base}/api/v1/message/${found.ID}`)).json(),
  );
  return { subject: message.Subject, text: message.Text };
}

const QueuedEmailSchema = z.object({
  payload: z.object({ to: z.string(), variables: z.record(z.string(), z.unknown()) }),
});

/** The variables of the newest queued `send-email` job of this template to this address, or `null`. */
async function queuedEmailVariables(
  template: string,
  to: string,
): Promise<Record<string, unknown> | null> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    let newest: { at: number; variables: Record<string, unknown> } | null = null;
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(
        cursor,
        'MATCH',
        `zappyo:*:bull:email:send-email.${template}.*`,
        'COUNT',
        200,
      );
      cursor = next;
      for (const key of keys) {
        // A job also owns `:lock` and `:logs` keys while the worker sends it; only the job is a hash.
        if ((await redis.type(key)) !== 'hash') {
          continue;
        }
        const [data, timestamp] = await redis.hmget(key, 'data', 'timestamp');
        const parsed = QueuedEmailSchema.safeParse(JSON.parse(data ?? 'null'));
        const at = Number(timestamp ?? 0);
        if (
          parsed.success &&
          parsed.data.payload.to === to &&
          (newest === null || at > newest.at)
        ) {
          newest = { at, variables: parsed.data.payload.variables };
        }
      }
    } while (cursor !== '0');
    return newest?.variables ?? null;
  } finally {
    redis.disconnect();
  }
}

/**
 * Checks the email a decision sent the developer: the queued `send-email` job of this template carries the
 * reviewer's text in `variable`; and, when the worker sends through SMTP (`SMTP_HOST`, Mailpit in
 * development and CI), the caught email's subject and plain text carry it too. Without SMTP the worker
 * writes emails to its log, so only the queued job is checked.
 */
export async function expectDeveloperEmail(email: {
  template: string;
  to: string;
  subject: string;
  variable: string;
  text: string;
}): Promise<void> {
  await expect
    .poll(async () => (await queuedEmailVariables(email.template, email.to))?.[email.variable], {
      timeout: 30_000,
      intervals: [500],
    })
    .toBe(email.text);
  if (optionalEnv('SMTP_HOST') === undefined) {
    return;
  }
  await expect
    .poll(async () => (await caughtEmail(email.to, email.subject))?.text ?? '', {
      timeout: 60_000,
      intervals: [1_000],
    })
    .toContain(email.text);
}
