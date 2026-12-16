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
import { createSmtpTransport, type EmailTransport } from './transport.js';

const database = useTestDatabase();
const queues = useTestQueues();

const SENDER = 'Zappyo <no-reply@zappyo.local>';

function smtpTransport(port: number): EmailTransport {
  return createSmtpTransport(
    { host: inject('mailpit').smtpHost, port, secure: false, user: undefined, password: undefined },
    SENDER,
  );
}

/** Starts a worker for the email queue with this transport; close it when done. */
async function startEmailWorker(email: EmailTransport): Promise<{ close(): Promise<void> }> {
  const runtime = createWorkerRuntime({
    redisUrl: queues.redisUrl,
    prefix: queues.prefix,
    services: {
      logger: captureLogger().logger,
      database: database.client,
      email,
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
  return runtime;
}

describe('send-email through the mail catcher', () => {
  it('delivers a queued email over SMTP, readable through the Mailpit API', async () => {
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
    const runtime = await startEmailWorker(smtpTransport(inject('mailpit').smtpPort));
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

  it('sends the settings test email with the sender name and Reply-To from the email settings', async () => {
    const to = uniqueTestAddress('settings-test');
    const payload: SendEmailPayload = {
      template: 'email-settings-test',
      to,
      dedupeKey: `email-settings-test:${to}`,
      fromName: 'Zappyo, "Games" Team',
      replyTo: 'help@example.test',
      variables: {
        sentByName: 'Ana <b>',
        settingsUrl: 'https://admin.zappyo.test/settings/email',
      },
    };
    const runtime = await startEmailWorker(smtpTransport(inject('mailpit').smtpPort));
    const job = await queues.add(SEND_EMAIL, payload, 'req-settings-test');
    await waitForState(queues.queue('email'), job.id ?? '', ['completed']);
    await runtime.close();

    const [email] = await waitForEmailsTo(to);
    expect(email?.Subject).toBe('Zappyo test email');
    // The address stays EMAIL_FROM's; the name comes from the settings, quoted as one name.
    expect(email?.From).toEqual({ Address: 'no-reply@zappyo.local', Name: 'Zappyo, "Games" Team' });
    expect(email?.ReplyTo).toEqual([expect.objectContaining({ Address: 'help@example.test' })]);
    expect(email?.Text).toContain('Ana <b> sent this test');
    expect(email?.HTML).toContain('Ana &lt;b&gt; sent this test');
  });

  it('retries an email the SMTP server could not take, and sends nothing meanwhile', async () => {
    const to = uniqueTestAddress('smtp-down');
    // Nothing listens on port 1: the connection is refused, as when the SMTP server is down.
    const runtime = await startEmailWorker(smtpTransport(1));
    const job = await queues.add(
      SEND_EMAIL,
      {
        template: 'email-settings-test',
        to,
        dedupeKey: `email-settings-test:${to}`,
        variables: { sentByName: 'Ana', settingsUrl: 'https://admin.zappyo.test/settings/email' },
      },
      'req-smtp-down',
    );
    // A failed attempt waits for its backoff (one minute, then longer) instead of failing for good.
    const waiting = await waitForState(queues.queue('email'), job.id ?? '', ['delayed']);
    await runtime.close();

    expect(waiting.attemptsMade).toBe(1);
    expect(waiting.opts.attempts).toBe(SEND_EMAIL.attempts);
    expect(await waitForEmailsTo(to, { timeoutMs: 300 })).toEqual([]);
  });

  // P6-BE-04 and P6-BE-10: the developer's emails, end to end. The same dedupe key twice sends one email.
  it('delivers a submission’s verify email once per dedupe key, with the developer’s text escaped', async () => {
    const to = uniqueTestAddress('developer');
    const payload: SendEmailPayload = {
      template: 'submission-verify-email',
      to,
      dedupeKey: `submission-verify:${to}`,
      variables: {
        contactName: 'Ana <b>',
        gameTitle: 'Owl <script>Run</script>',
        verifyUrl: 'https://zappyo.test/submit-game/verify?token=mailpit-verify',
        expiresAt: '2026-12-17T10:00:00.000Z',
        statusUrl: 'https://zappyo.test/submit-game/status?token=mailpit-status',
      },
    };
    const runtime = await startEmailWorker(smtpTransport(inject('mailpit').smtpPort));
    const first = await queues.add(SEND_EMAIL, payload, 'req-verify-1');
    await waitForState(queues.queue('email'), first.id ?? '', ['completed']);
    const second = await queues.add(SEND_EMAIL, payload, 'req-verify-2');
    await waitForState(queues.queue('email'), second.id ?? '', ['completed']);
    await runtime.close();

    const emails = await waitForEmailsTo(to, { count: 2, timeoutMs: 1_500 });
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email?.Text).toContain('https://zappyo.test/submit-game/verify?token=mailpit-verify');
    expect(email?.HTML).toContain('Owl &lt;script&gt;Run&lt;/script&gt;');
    expect(email?.HTML).not.toContain('<script>');
  });

  it('delivers a submission’s rejection with the reviewer’s reason escaped', async () => {
    const to = uniqueTestAddress('rejected');
    const runtime = await startEmailWorker(smtpTransport(inject('mailpit').smtpPort));
    const job = await queues.add(
      SEND_EMAIL,
      {
        template: 'submission-rejected',
        to,
        dedupeKey: `submission-rejected:${to}`,
        variables: {
          contactName: 'Ana',
          gameTitle: 'Owl Run',
          reason: 'The game <img src=x> copies another game.',
          statusUrl: 'https://zappyo.test/submit-game/status?token=mailpit-status',
        },
      },
      'req-rejected',
    );
    await waitForState(queues.queue('email'), job.id ?? '', ['completed']);
    await runtime.close();

    const [email] = await waitForEmailsTo(to);
    expect(email?.Text).toContain('The game <img src=x> copies another game.');
    expect(email?.HTML).toContain('&lt;img src=x&gt;');
  });
});
