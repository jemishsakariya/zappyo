import { tmpdir } from 'node:os';
import { SEND_EMAIL, type SendEmailPayload } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { createWorkerRuntime } from '#src/common/runtime.js';
import { DEFAULT_CONCURRENCY } from '#src/config/config.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
  useTestQueues,
  waitForState,
} from '#test/helpers/test-worker.js';

import { sendEmailJob } from './send-email.job.js';

const database = useTestDatabase();
const queues = useTestQueues();

const INVITE: SendEmailPayload = {
  template: 'admin-invite',
  to: 'new.admin@example.com',
  dedupeKey: 'admin-invite:0190f0f0-0000-7000-8000-000000000001',
  variables: {
    displayName: 'Ana <script>',
    inviteUrl: 'https://admin.zappyo.test/reset-password?token=abc',
    expiresAt: '2026-12-08T10:00:00.000Z',
  },
};

describe('send-email', () => {
  it('sends the invite once per dedupeKey, with the link, escaped HTML and no address in the log', async () => {
    const emails = captureEmails();
    const captured = captureLogger();
    const runtime = createWorkerRuntime({
      redisUrl: queues.redisUrl,
      prefix: queues.prefix,
      services: {
        logger: captured.logger,
        database: database.client,
        email: emails.transport,
        storage: unusedStorage(),
        clamav: unusedClamav(),
        tempDir: tmpdir(),
        internalApi: unusedInternalApi(),
        website: null,
        now: () => new Date(),
      },
      jobs: [sendEmailJob],
      concurrency: DEFAULT_CONCURRENCY,
      shutdownTimeoutMs: 5_000,
      queues: ['email'],
    });
    await runtime.start();

    const first = await queues.add(SEND_EMAIL, INVITE, 'req-invite');
    const second = await queues.add(SEND_EMAIL, INVITE, 'req-invite-again');
    expect(second.id).toBe(first.id);
    await waitForState(queues.queue('email'), first.id ?? '', ['completed']);
    await runtime.close();

    expect(emails.sent).toHaveLength(1);
    const [sent] = emails.sent;
    expect(sent?.to).toBe('new.admin@example.com');
    expect(sent?.subject).toBe('You are invited to the Zappyo admin panel');
    expect(sent?.text).toContain('https://admin.zappyo.test/reset-password?token=abc');
    expect(sent?.text).toContain('8 December 2026');
    expect(sent?.html).toContain('Ana &lt;script&gt;');
    expect(sent?.html).not.toContain('<script>');
    expect(JSON.stringify(captured.lines)).not.toContain('new.admin@example.com');
  });

  it('renders the password reset email', async () => {
    const emails = captureEmails();
    await sendEmailJob.run(
      {
        id: '1',
        name: 'send-email',
        data: {
          payload: {
            template: 'admin-password-reset',
            to: 'someone@example.com',
            dedupeKey: 'admin-password-reset:1',
            variables: {
              displayName: 'Sam',
              resetUrl: 'https://admin.zappyo.test/reset-password?token=xyz',
              expiresAt: '2026-12-05T10:30:00.000Z',
            },
          },
          requestId: null,
        },
        attemptsMade: 0,
      },
      {
        logger: captureLogger().logger,
        database: database.client,
        email: emails.transport,
        storage: unusedStorage(),
        clamav: unusedClamav(),
        tempDir: tmpdir(),
        internalApi: unusedInternalApi(),
        website: null,
        now: () => new Date(),
      },
      new AbortController().signal,
    );
    expect(emails.sent[0]).toMatchObject({ subject: 'Reset your Zappyo admin password' });
    expect(emails.sent[0]?.text).toContain('token=xyz');
  });
});
