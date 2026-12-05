import { randomUUID } from 'node:crypto';

import { queuePrefixOf, type SendEmailPayload } from '@zappyo/validation';
import { Queue } from 'bullmq';
import { pino } from 'pino';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createJobProducer } from '#src/common/queues/job-producer.js';

import { createQueueEmailOutbox } from './email-outbox.js';

const prefix = queuePrefixOf('test', `e${randomUUID().replaceAll('-', '').slice(0, 12)}`);
const queue = new Queue('email', { connection: { url: inject('redisUrl') }, prefix });

afterAll(async () => {
  await queue.obliterate({ force: true });
  await queue.close();
});

const INVITE: SendEmailPayload = {
  template: 'admin-invite',
  to: 'new.admin@example.com',
  dedupeKey: 'admin-invite:0190f0f0-0000-7000-8000-000000000002',
  variables: {
    displayName: 'Ana',
    inviteUrl: 'https://admin.zappyo.test/reset-password?token=abc',
    expiresAt: '2026-12-08T10:00:00.000Z',
  },
};

describe('the email outbox', () => {
  it('queues one send-email job per dedupeKey, with the request id', async () => {
    const jobs = createJobProducer({
      redisUrl: inject('redisUrl'),
      prefix,
      logger: pino({ level: 'silent' }),
    });
    const outbox = createQueueEmailOutbox(jobs);
    await outbox.send(INVITE, { requestId: 'req-1' });
    await outbox.send(INVITE, { requestId: 'req-2' });
    await jobs.close();

    const queued = await queue.getJobs(['waiting', 'delayed', 'active', 'completed']);
    expect(queued).toHaveLength(1);
    expect(queued[0]?.name).toBe('send-email');
    expect(queued[0]?.id).toBe('send-email.admin-invite.0190f0f0-0000-7000-8000-000000000002');
    expect(queued[0]?.data).toEqual({ payload: INVITE, requestId: 'req-1' });
  });
});
