/**
 * P6-BE-02: the `Idempotency-Key` hook with a real Redis, on a small app that has the API's hooks in the
 * API's order (idempotency, then the bot check) and one form route that counts the rows it "creates".
 */
import { randomUUID } from 'node:crypto';

import { BotCheckTokenSchema, ErrorBodySchema } from '@zappyo/validation';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { useTestRedis } from '#test/helpers/test-redis.js';

import { BOT_CHECK_TEST_TOKEN, createBotChecker, registerBotCheck } from '../bot-check/index.js';
import { createRedisClient, type RedisClient } from '../cache/redis.js';
import { BusinessRuleError, registerErrorHandling } from '../errors/index.js';
import {
  IDEMPOTENCY_HEADER,
  IDEMPOTENCY_REPLAYED_HEADER,
  IDEMPOTENCY_TTL_SECONDS,
  registerIdempotency,
} from './idempotency.js';

const redis = useTestRedis();
const silent = pino({ level: 'silent' });

/** Rows the form route created, in order. */
let rows: string[] = [];
/** While set, the slow route waits for it. */
let holdSlowRoute: Promise<void> | null = null;

async function buildFormApp(client: RedisClient): Promise<FastifyInstance> {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);
  registerIdempotency(app, { redis: client, keys: redis.keys, logger: silent });
  registerBotCheck(app, createBotChecker({ config: { mode: 'test' }, logger: silent }));

  const body = z.strictObject({ name: z.string().min(1), botCheckToken: BotCheckTokenSchema });
  app.post(
    '/v1/forms/:slug',
    {
      config: { idempotency: true, botCheck: true },
      schema: {
        params: z.object({ slug: z.string() }),
        body,
        response: { 201: z.object({ row: z.number(), name: z.string() }) },
      },
    },
    async (request, reply) => {
      if (request.body.name === 'refuse') {
        throw new BusinessRuleError('BUSINESS_RULE_FAILED', 'Refused.');
      }
      if (request.body.name === 'slow' && holdSlowRoute !== null) {
        await holdSlowRoute;
      }
      rows.push(request.body.name);
      return reply.code(201).send({ row: rows.length, name: request.body.name });
    },
  );
  await app.ready();
  return app;
}

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildFormApp(redis.client);
});

afterAll(async () => {
  await app.close();
});

type InjectResponse = Awaited<ReturnType<FastifyInstance['inject']>>;

async function send(
  key: string | null,
  payload: Record<string, unknown>,
  slug = 'contact',
): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: `/v1/forms/${slug}`,
    headers: key === null ? {} : { [IDEMPOTENCY_HEADER]: key },
    payload: { botCheckToken: BOT_CHECK_TEST_TOKEN, ...payload },
  });
}

function errorCodeOf(response: InjectResponse): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

describe('Idempotency-Key', () => {
  it('is required: a request without one or with a non-UUID is 400 and creates nothing', async () => {
    rows = [];
    const missing = await send(null, { name: 'Asha' });
    const malformed = await send('not-a-uuid', { name: 'Asha' });

    expect(missing.statusCode).toBe(400);
    expect(errorCodeOf(missing)).toBe('VALIDATION_ERROR');
    expect(malformed.statusCode).toBe(400);
    expect(rows).toEqual([]);
  });

  it('replays the first answer for the same key and body, and creates one row', async () => {
    rows = [];
    const key = randomUUID();
    const first = await send(key, { name: 'Asha' });
    // A second try carries a new bot-check token (here one the checker would refuse): the replay
    // answers before the bot check runs.
    const again = await send(key, { name: 'Asha', botCheckToken: 'a-new-token' });

    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(201);
    expect(again.json()).toEqual(first.json());
    expect(again.headers[IDEMPOTENCY_REPLAYED_HEADER]).toBe('true');
    expect(first.headers[IDEMPOTENCY_REPLAYED_HEADER]).toBeUndefined();
    expect(again.headers['content-type']).toBe(first.headers['content-type']);
    expect(rows).toEqual(['Asha']);
  });

  it('keeps the answer for 24 hours', async () => {
    const key = randomUUID();
    await send(key, { name: 'Kept' });

    const stored = await redis.client.keys(`*:idem:*:${key}`);
    expect(stored).toHaveLength(1);
    const ttl = await redis.client.ttl(stored[0] ?? '');
    expect(ttl).toBeGreaterThan(IDEMPOTENCY_TTL_SECONDS - 60);
    expect(ttl).toBeLessThanOrEqual(IDEMPOTENCY_TTL_SECONDS);
  });

  it('refuses the same key with another body or another route parameter', async () => {
    rows = [];
    const key = randomUUID();
    await send(key, { name: 'Asha' });

    const otherBody = await send(key, { name: 'Ravi' });
    const otherSlug = await send(key, { name: 'Asha' }, 'reports');

    expect(otherBody.statusCode).toBe(422);
    expect(errorCodeOf(otherBody)).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(otherSlug.statusCode).toBe(422);
    expect(rows).toEqual(['Asha']);
  });

  it('treats different keys as different requests', async () => {
    rows = [];
    await send(randomUUID(), { name: 'Asha' });
    await send(randomUUID(), { name: 'Asha' });

    expect(rows).toEqual(['Asha', 'Asha']);
  });

  it('frees the key after a refusal, so the corrected form can be sent with it', async () => {
    rows = [];
    const key = randomUUID();
    const refused = await send(key, { name: 'refuse' });
    const noBotCheck = await send(key, { name: 'Asha', botCheckToken: '' });
    const corrected = await send(key, { name: 'Asha' });

    expect(refused.statusCode).toBe(422);
    expect(errorCodeOf(refused)).toBe('BUSINESS_RULE_FAILED');
    expect(noBotCheck.statusCode).toBe(403);
    expect(errorCodeOf(noBotCheck)).toBe('BOT_CHECK_FAILED');
    expect(corrected.statusCode).toBe(201);
    expect(rows).toEqual(['Asha']);
  });

  it('answers 409 while the first request with the key is still running', async () => {
    rows = [];
    const key = randomUUID();
    let release = (): void => undefined;
    holdSlowRoute = new Promise((resolve) => {
      release = resolve;
    });
    const first = send(key, { name: 'slow' });
    // Wait until the first request has reserved the key.
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if ((await redis.client.keys(`*:idem:*:${key}`)).length > 0) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    const second = await send(key, { name: 'slow' });
    release();
    holdSlowRoute = null;

    expect(second.statusCode).toBe(409);
    expect(errorCodeOf(second)).toBe('IDEMPOTENCY_KEY_IN_PROGRESS');
    expect((await first).statusCode).toBe(201);
    expect(rows).toEqual(['slow']);
  });
});

describe('Idempotency-Key with Redis down', () => {
  it('answers 503 and creates nothing', async () => {
    rows = [];
    // Nothing listens on this port: every command fails at once.
    const broken = createRedisClient({ url: 'redis://127.0.0.1:1', logger: silent });
    const brokenApp = await buildFormApp(broken);
    try {
      const response = await brokenApp.inject({
        method: 'POST',
        url: '/v1/forms/contact',
        headers: { [IDEMPOTENCY_HEADER]: randomUUID() },
        payload: { name: 'Asha', botCheckToken: BOT_CHECK_TEST_TOKEN },
      });

      expect(response.statusCode).toBe(503);
      expect(errorCodeOf(response)).toBe('SERVICE_UNAVAILABLE');
      expect(response.headers['retry-after']).toBe('5');
      expect(rows).toEqual([]);
    } finally {
      await brokenApp.close();
      broken.disconnect();
    }
  });
});
