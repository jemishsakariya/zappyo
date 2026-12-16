/**
 * `Idempotency-Key` for public forms (decision 0028 section 4, kyp/api-design.md section 11). A route turns
 * it on with one line, `config: { idempotency: true }`; the browser sends a UUID it made once for the form.
 *
 * - The first request reserves the key (route + key) in Redis for a minute while it runs. A second request
 *   with the key meanwhile is `409 IDEMPOTENCY_KEY_IN_PROGRESS`.
 * - A `2xx` answer is kept for 24 hours with a hash of the request (route parameters and body, without
 *   `botCheckToken`, which is new on every try). The same key and request get that answer again, marked
 *   `Idempotent-Replayed: true`; the same key with another request is `422 IDEMPOTENCY_KEY_REUSED`.
 * - Any other answer frees the key, so a corrected form can be sent again with it.
 * - Redis down: `503`, because without the key the form could create its row twice. (Submissions also have
 *   a unique column as the last guard.)
 *
 * The hook runs before the bot check (`registerBotCheck`), so a replayed answer does not spend a new
 * single-use bot-check token, and after the body passed its schema, so a mistake never reserves the key.
 * The route's own rate limit still counts the retry: it is checked when the request arrives.
 */
import { IdempotencyKeySchema } from '@zappyo/validation';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import { z } from 'zod';

import type { RedisClient, RedisKeys } from '../cache/redis.js';
import { sha256Hex } from '../crypto/index.js';
import {
  BusinessRuleError,
  ConflictError,
  ServiceUnavailableError,
  ValidationError,
} from '../errors/index.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Require an `Idempotency-Key` header and replay the first answer to a repeat. */
    idempotency?: true;
  }
}

export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_REPLAYED_HEADER = 'idempotent-replayed';
/** How long a finished answer is kept. */
export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;
/** How long a running request holds its key; longer than any form route takes. */
export const IDEMPOTENCY_PENDING_SECONDS = 60;

const StoredEntrySchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('pending'), requestHash: z.string() }),
  z.object({
    state: z.literal('done'),
    requestHash: z.string(),
    statusCode: z.number().int(),
    contentType: z.string().nullable(),
    payload: z.string(),
  }),
]);
type StoredEntry = z.infer<typeof StoredEntrySchema>;

/** The same value with object keys sorted at every level, so equal bodies hash the same. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'botCheckToken')
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  }
  return value;
}

/** A hash of what the request asks for: its route parameters and its body. */
export function hashIdempotentRequest(params: unknown, body: unknown): string {
  return sha256Hex(JSON.stringify(canonical({ params: params ?? null, body: body ?? null })));
}

export interface IdempotencyStoreDependencies {
  redis: RedisClient;
  keys: RedisKeys;
  logger: Logger;
}

interface Reservation {
  redisKey: string;
  requestHash: string;
}

const reservations = new WeakMap<FastifyRequest, Reservation>();

function keyOf(request: FastifyRequest): string {
  const header = request.headers[IDEMPOTENCY_HEADER];
  const parsed = IdempotencyKeySchema.safeParse(typeof header === 'string' ? header : undefined);
  if (!parsed.success) {
    throw new ValidationError('VALIDATION_ERROR', 'Send an Idempotency-Key header (a UUID).', [
      { path: `headers.${IDEMPOTENCY_HEADER}`, message: 'Send a UUID.' },
    ]);
  }
  return parsed.data.toLowerCase();
}

/**
 * Register before the bot check (`registerBotCheck`). Uses the `idem` Redis area:
 * `idem:{hash of method and route}:{key}`.
 */
export function registerIdempotency(
  app: FastifyInstance,
  { redis, keys, logger }: IdempotencyStoreDependencies,
): void {
  async function read(redisKey: string): Promise<StoredEntry | null> {
    const raw = await redis.get(redisKey);
    if (raw === null) {
      return null;
    }
    const parsed = StoredEntrySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  }

  function unavailable(error: unknown): ServiceUnavailableError {
    logger.warn({ err: error }, 'idempotency store unavailable');
    return new ServiceUnavailableError('SERVICE_UNAVAILABLE', 'Please try again in a moment.', {
      retryAfterSeconds: 5,
    });
  }

  /** Reserve the key (`null`: the request may run), or return the finished answer to send again. */
  async function reserveOrFindAnswer(
    reservation: Reservation,
  ): Promise<Extract<StoredEntry, { state: 'done' }> | null> {
    const pending: StoredEntry = { state: 'pending', requestHash: reservation.requestHash };
    // Twice at most: the stored entry may expire between the failed reservation and the read.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let reserved: string | null;
      let stored: StoredEntry | null;
      try {
        reserved = await redis.set(
          reservation.redisKey,
          JSON.stringify(pending),
          'EX',
          IDEMPOTENCY_PENDING_SECONDS,
          'NX',
        );
        stored = reserved === null ? await read(reservation.redisKey) : null;
      } catch (error) {
        throw unavailable(error);
      }
      if (reserved !== null) {
        return null;
      }
      if (stored === null) {
        continue;
      }
      if (stored.requestHash !== reservation.requestHash) {
        throw new BusinessRuleError(
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different request.',
        );
      }
      if (stored.state === 'pending') {
        throw new ConflictError(
          'IDEMPOTENCY_KEY_IN_PROGRESS',
          'The first request with this key is still running. Try again in a moment.',
        );
      }
      return stored;
    }
    throw new ConflictError(
      'IDEMPOTENCY_KEY_IN_PROGRESS',
      'The first request with this key is still running. Try again in a moment.',
    );
  }

  app.addHook('preHandler', async (request, reply) => {
    if (request.routeOptions.config.idempotency !== true) {
      return;
    }
    const routeScope = sha256Hex(`${request.method} ${request.routeOptions.url ?? ''}`).slice(
      0,
      24,
    );
    const reservation: Reservation = {
      redisKey: keys.key('idem', routeScope, keyOf(request)),
      requestHash: hashIdempotentRequest(request.params, request.body),
    };
    const answer = await reserveOrFindAnswer(reservation);
    if (answer === null) {
      reservations.set(request, reservation);
      return undefined;
    }
    request.log.info({ statusCode: answer.statusCode }, 'idempotent request replayed');
    reply.code(answer.statusCode).header(IDEMPOTENCY_REPLAYED_HEADER, 'true');
    if (answer.contentType !== null) {
      reply.header('content-type', answer.contentType);
    }
    // Sending from a hook ends the request here: the bot check and the handler do not run.
    return reply.send(answer.payload);
  });

  app.addHook('onSend', async (request, reply, payload) => {
    const reservation = reservations.get(request);
    if (reservation === undefined) {
      return payload;
    }
    reservations.delete(request);
    const isSuccess = reply.statusCode >= 200 && reply.statusCode < 300;
    try {
      if (isSuccess && typeof payload === 'string') {
        const contentType = reply.getHeader('content-type');
        const done: StoredEntry = {
          state: 'done',
          requestHash: reservation.requestHash,
          statusCode: reply.statusCode,
          contentType: typeof contentType === 'string' ? contentType : null,
          payload,
        };
        await redis.set(reservation.redisKey, JSON.stringify(done), 'EX', IDEMPOTENCY_TTL_SECONDS);
      } else {
        // A refusal or an error: the form may be corrected and sent again with the same key.
        await redis.del(reservation.redisKey);
      }
    } catch (error) {
      // The answer itself is fine; a retry then runs again (and meets the route's own guards).
      request.log.warn({ err: error }, 'could not store the idempotent answer');
    }
    return payload;
  });
}
