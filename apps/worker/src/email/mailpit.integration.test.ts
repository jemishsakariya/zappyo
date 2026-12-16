/**
 * P6-PL-02: an email the worker sends through SMTP arrives in the local mail catcher, and tests can read it
 * back through Mailpit's API. The same path carries every Phase 6 email in development and CI.
 */
import { tmpdir } from 'node:os';

import { SEND_EMAIL, type SendEmailPayload } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';
import { inject } from 'vitest';

import { createWorkerRuntime } from '#src/common/runtime.js';
import { DEFAULT_CONCURRENCY } from '#src/config/config.js';
import { uniqueTestAddress, waitForEmailsTo } from '#test/helpers/mailpit.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
  useTestQueues,
  waitForState,
} from '#test/helpers/test-worker.js';

import { sendEmailJob } from './send-email.job.js';
import { createSmtpTransport } from './transport.js';

const database = useTestDatabase();
const queues = useTestQueues();

describe('send-email through the mail catcher', () => {
  it('delivers a queued email over SMTP, readable through the Mailpit API', async () => {
    const mailpit = inject('mailpit');
    const to = uniqueTestAddress('invite');
    const payload: SendEmailPayload = {
      template: 'admin-invite',
      to,
      dedupeKey: `admin-invite:${to}`,
      variables: {
        displayName: 'Ana <b>',
        inviteUrl: 'https://admin.zappyo.test/reset-password?token=mailpit',
        expiresAt: '2026-12-20T10:00:00.000Z',
      },
    };
    const runtime = createWorkerRuntime({
      redisUrl: queues.redisUrl,
      prefix: queues.prefix,
      services: {
        logger: captureLogger().logger,
        database: database.client,
        email: createSmtpTransport(
          {
            host: mailpit.smtpHost,
            port: mailpit.smtpPort,
            secure: false,
            user: undefined,
            password: undefined,
          },
          'Zappyo <no-reply@zappyo.local>',
        ),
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
    const job = await queues.add(SEND_EMAIL, payload, 'req-mailpit');
    await waitForState(queues.queue('email'), job.id ?? '', ['completed']);
    await runtime.close();

    const [email, extra] = await waitForEmailsTo(to);
    expect(extra).toBeUndefined();
    expect(email?.Subject).toBe('You are invited to the Zappyo admin panel');
    expect(email?.From).toEqual({ Address: 'no-reply@zappyo.local', Name: 'Zappyo' });
    expect(email?.To).toEqual([{ Address: to }]);
    expect(email?.Text).toContain('https://admin.zappyo.test/reset-password?token=mailpit');
    expect(email?.HTML).toContain('Ana &lt;b&gt;');
  });
});
