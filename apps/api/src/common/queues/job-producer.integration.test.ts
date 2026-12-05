import { randomUUID } from 'node:crypto';

import {
  CLEANUP_EXPIRED_SESSIONS,
  defineJobSpec,
  queuePrefixOf,
  stableJobId,
} from '@zappyo/validation';
import { Queue } from 'bullmq';
import { pino } from 'pino';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { ServiceUnavailableError } from '#src/common/errors/index.js';

import { createJobProducer } from './job-producer.js';

const prefix = queuePrefixOf('test', `p${randomUUID().replaceAll('-', '').slice(0, 12)}`);
const logger = pino({ level: 'silent' });

const KEYED = defineJobSpec({
  name: 'keyed-job',
  queue: 'email',
  payload: z.object({ thingId: z.string().min(1) }),
  attempts: 6,
  backoff: { type: 'exponential', delayMs: 60_000 },
  timeoutMs: 1_000,
  jobId: ({ thingId }) => stableJobId('keyed-job', `thing:${thingId}`),
});

const opened: Queue[] = [];
function readQueue(name: 'email' | 'maintenance'): Queue {
  const queue = new Queue(name, { connection: { url: inject('redisUrl') }, prefix });
  opened.push(queue);
  return queue;
}

afterAll(async () => {
  for (const queue of opened) {
    await queue.obliterate({ force: true });
    await queue.close();
  }
});

describe('the job producer', () => {
  it('stores the payload, the request id and the spec’s retry settings, as the worker expects', async () => {
    const producer = createJobProducer({ redisUrl: inject('redisUrl'), prefix, logger });
    const jobId = await producer.enqueue(CLEANUP_EXPIRED_SESSIONS, {}, { requestId: 'req-123' });
    await producer.close();

    const job = await readQueue('maintenance').getJob(jobId);
    expect(job?.name).toBe('cleanup-expired-sessions');
    expect(job?.data).toEqual({ payload: {}, requestId: 'req-123' });
    expect(job?.opts).toMatchObject({
      attempts: 3,
      backoff: { type: 'exponential', delay: 60_000 },
    });
  });

  it('uses the stable job id, so the same work is queued once', async () => {
    const producer = createJobProducer({ redisUrl: inject('redisUrl'), prefix, logger });
    const first = await producer.enqueue(KEYED, { thingId: '42' }, { requestId: null });
    const second = await producer.enqueue(KEYED, { thingId: '42' }, { requestId: null });
    await producer.close();

    expect(first).toBe('keyed-job.thing.42');
    expect(second).toBe(first);
    expect(await readQueue('email').getJobCounts('waiting')).toEqual({ waiting: 1 });
  });

  it('refuses a payload that does not match the schema', async () => {
    const producer = createJobProducer({ redisUrl: inject('redisUrl'), prefix, logger });
    await expect(producer.enqueue(KEYED, { thingId: '' }, { requestId: null })).rejects.toThrow();
    await producer.close();
  });

  it('answers 503 when Redis cannot be reached', async () => {
    const producer = createJobProducer({ redisUrl: 'redis://127.0.0.1:1', prefix, logger });
    await expect(
      producer.enqueue(CLEANUP_EXPIRED_SESSIONS, {}, { requestId: null }),
    ).rejects.toBeInstanceOf(ServiceUnavailableError);
    await producer.close();
  });
});
