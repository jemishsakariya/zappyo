import { Writable } from 'node:stream';

import { REVALIDATE_JOB_MAX_TAGS, REVALIDATE_WEB_CACHE } from '@zappyo/validation';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import type { JobProducer } from '../queues/job-producer.js';
import { createCacheInvalidator } from './cache-invalidator.js';

const CONTEXT = { requestId: 'req-1' };

function setup(options: { failing?: boolean } = {}) {
  const sent: string[][] = [];
  const cleared: string[][] = [];
  const logLines: Array<{ level: number; msg: string }> = [];
  const jobs: Pick<JobProducer, 'enqueue'> = {
    enqueue(spec, payload) {
      if (options.failing === true) {
        return Promise.reject(new Error('Redis is down'));
      }
      expect(spec.name).toBe(REVALIDATE_WEB_CACHE.name);
      sent.push(REVALIDATE_WEB_CACHE.payload.parse(payload).tags);
      return Promise.resolve('job-1');
    },
  };
  const destination = new Writable({
    write(chunk: Buffer, _encoding, done) {
      const line: unknown = JSON.parse(chunk.toString());
      if (typeof line === 'object' && line !== null) {
        logLines.push({
          level: Number(Reflect.get(line, 'level')),
          msg: String(Reflect.get(line, 'msg')),
        });
      }
      done();
    },
  });
  const invalidator = createCacheInvalidator({
    jobs,
    logger: pino(destination),
    clearCachedReads: (tags) => {
      cleared.push([...tags]);
      return Promise.resolve();
    },
  });
  return { invalidator, sent, cleared, logLines };
}

describe('cacheInvalidator.invalidate', () => {
  it('queues one job with each tag once, after clearing the API’s own reads', async () => {
    const { invalidator, sent, cleared } = setup();
    await invalidator.invalidate(['home', 'game:car-racing', 'home', 'games'], CONTEXT);
    expect(sent).toEqual([['home', 'game:car-racing', 'games']]);
    expect(cleared).toEqual([['home', 'game:car-racing', 'games']]);
  });

  it('queues nothing for an empty list', async () => {
    const { invalidator, sent } = setup();
    await invalidator.invalidate([], CONTEXT);
    expect(sent).toEqual([]);
  });

  it('leaves out tags the website does not know, and logs them as an error', async () => {
    const { invalidator, sent, logLines } = setup();
    await invalidator.invalidate(['home', 'game:Not A Slug', 'everything'], CONTEXT);
    expect(sent).toEqual([['home']]);
    expect(logLines.some((line) => line.level === 50 && line.msg.includes('does not know'))).toBe(
      true,
    );
  });

  it('never throws when the job cannot be queued: the change is already saved', async () => {
    const { invalidator, logLines } = setup({ failing: true });
    await expect(invalidator.invalidate(['home'], CONTEXT)).resolves.toBeUndefined();
    expect(
      logLines.some((line) => line.level === 50 && line.msg.includes('could not be queued')),
    ).toBe(true);
  });

  it('splits a list longer than one job takes', async () => {
    const { invalidator, sent } = setup();
    const tags = Array.from(
      { length: REVALIDATE_JOB_MAX_TAGS + 2 },
      (_, index) => `game:g${String(index)}`,
    );
    await invalidator.invalidate(tags, CONTEXT);
    expect(sent.map((chunk) => chunk.length)).toEqual([REVALIDATE_JOB_MAX_TAGS, 2]);
  });
});

describe('cacheInvalidator.combine', () => {
  it('sends every refresh made inside it as one job when it ends', async () => {
    const { invalidator, sent } = setup();
    const result = await invalidator.combine(async () => {
      await invalidator.invalidate(['game:a', 'games'], CONTEXT);
      await invalidator.invalidate(['game:b', 'games'], CONTEXT);
      expect(sent).toEqual([]);
      return 'done';
    }, CONTEXT);
    expect(result).toBe('done');
    expect(sent).toEqual([['game:a', 'games', 'game:b']]);
  });

  it('sends what it holds even when the work throws part way', async () => {
    const { invalidator, sent } = setup();
    await expect(
      invalidator.combine(async () => {
        await invalidator.invalidate(['game:a'], CONTEXT);
        throw new Error('stopped');
      }, CONTEXT),
    ).rejects.toThrow('stopped');
    expect(sent).toEqual([['game:a']]);
  });

  it('lets an inner combine join the outer one', async () => {
    const { invalidator, sent } = setup();
    await invalidator.combine(async () => {
      await invalidator.combine(() => invalidator.invalidate(['game:a'], CONTEXT), CONTEXT);
      await invalidator.invalidate(['game:b'], CONTEXT);
    }, CONTEXT);
    expect(sent).toEqual([['game:a', 'game:b']]);
  });

  it('does not hold refreshes made outside it at the same time', async () => {
    const { invalidator, sent } = setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const combined = invalidator.combine(async () => {
      await gate;
      await invalidator.invalidate(['game:inside'], CONTEXT);
    }, CONTEXT);
    await invalidator.invalidate(['game:outside'], CONTEXT);
    release();
    await combined;
    expect(sent).toEqual([['game:outside'], ['game:inside']]);
  });

  it('queues nothing when nothing inside it changed', async () => {
    const { invalidator, sent } = setup();
    await invalidator.combine(() => Promise.resolve(), CONTEXT);
    expect(sent).toEqual([]);
  });
});
