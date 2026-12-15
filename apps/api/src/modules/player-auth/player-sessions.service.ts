/**
 * Player sessions (kyp/backend/auth-and-permissions.md sections 3 and 11, decisions BE-0003 and BE-0020).
 * The same building blocks as admin sessions: PostgreSQL holds every session, Redis a 60-second copy, and
 * only hashes of the session token and of the CSRF token are stored. Players stay signed in much longer:
 * 30 days without a visit, 90 days at most.
 */
import { playerPreferencesOf, PlayerPreferencesSchema } from '@zappyo/validation';
import type { Logger } from 'pino';
import { z } from 'zod';

import { deriveCsrfToken, hashCsrfToken } from '../../common/auth/csrf-token.js';
import type {
  PlayerSessionAuthenticator,
  PlayerSessionContext,
} from '../../common/auth/player-session.js';
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import { generateToken, sha256Hex } from '../../common/crypto/index.js';
import { UnauthenticatedError } from '../../common/errors/index.js';
import type { Clock } from '../../common/time/clock.js';
import type { PlayerSessionsRepository, SessionWithPlayer } from './player-sessions.repository.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface PlayerSessionPolicy {
  /** A session ends after this long without a request. */
  idleTimeoutMs: number;
  /** A session ends this long after login, however active it is. */
  absoluteLifetimeMs: number;
  /** `last_seen_at` is written at most this often. */
  touchIntervalMs: number;
  /** How long the Redis copy lives. */
  cacheTtlSeconds: number;
}

export const DEFAULT_PLAYER_SESSION_POLICY: PlayerSessionPolicy = {
  idleTimeoutMs: 30 * DAY,
  absoluteLifetimeMs: 90 * DAY,
  touchIntervalMs: MINUTE,
  cacheTtlSeconds: 60,
};

/** The Redis copy. Dates are milliseconds so the value round-trips through JSON. */
const CachedSessionSchema = z.object({
  sessionId: z.string(),
  playerUserId: z.string(),
  email: z.string(),
  displayName: z.string(),
  isEmailVerified: z.boolean(),
  preferences: PlayerPreferencesSchema,
  csrfTokenHash: z.string(),
  expiresAt: z.number(),
  lastSeenAt: z.number(),
});
type CachedSession = z.infer<typeof CachedSessionSchema>;

export interface StartedPlayerSession {
  /** The raw token for the cookie. Never stored. */
  token: string;
  sessionId: string;
  expiresAt: Date;
}

export interface PlayerSessionService extends PlayerSessionAuthenticator {
  start(input: {
    playerUserId: string;
    userAgent: string | undefined;
  }): Promise<StartedPlayerSession>;
  /** Give a session a new token, keeping its expiry (after a password change). */
  renewToken(sessionId: string, expiresAt: Date): Promise<StartedPlayerSession>;
  /** End one session at once (database and cache). */
  end(sessionId: string): Promise<void>;
  /** End the session of a raw cookie token, if it is open (a new login replaces it). */
  endByToken(token: string): Promise<void>;
  /** End every session of a player at once, except `exceptSessionId`. */
  endAllOf(playerUserId: string, exceptSessionId?: string): Promise<void>;
  /** Make every open session of a player reload it on the next request (after the email is confirmed). */
  refreshAllOf(playerUserId: string): Promise<void>;
  readonly policy: PlayerSessionPolicy;
}

export interface PlayerSessionServiceDependencies {
  repository: PlayerSessionsRepository;
  redis: RedisClient;
  keys: RedisKeys;
  logger: Logger;
  clock: Clock;
  policy?: PlayerSessionPolicy;
}

function toCached(row: SessionWithPlayer): CachedSession {
  return {
    sessionId: row.id,
    playerUserId: row.playerUser.id,
    email: row.playerUser.email,
    displayName: row.playerUser.displayName,
    isEmailVerified: row.playerUser.emailVerifiedAt !== null,
    preferences: playerPreferencesOf(row.playerUser.preferences),
    csrfTokenHash: row.csrfTokenHash,
    expiresAt: row.expiresAt.getTime(),
    lastSeenAt: row.lastSeenAt.getTime(),
  };
}

function toContext(cached: CachedSession): PlayerSessionContext {
  return {
    sessionId: cached.sessionId,
    playerUserId: cached.playerUserId,
    email: cached.email,
    displayName: cached.displayName,
    isEmailVerified: cached.isEmailVerified,
    preferences: cached.preferences,
    csrfTokenHash: cached.csrfTokenHash,
    expiresAt: new Date(cached.expiresAt),
  };
}

export function createPlayerSessionService({
  repository,
  redis,
  keys,
  logger,
  clock,
  policy = DEFAULT_PLAYER_SESSION_POLICY,
}: PlayerSessionServiceDependencies): PlayerSessionService {
  const cacheKey = (tokenHash: string): string => keys.key('sess:player', tokenHash);

  async function readCache(tokenHash: string): Promise<CachedSession | null> {
    try {
      const raw = await redis.get(cacheKey(tokenHash));
      if (raw === null) {
        return null;
      }
      const parsed = CachedSessionSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      logger.warn({ err: error }, 'player session cache read failed; using the database');
      return null;
    }
  }

  async function writeCache(tokenHash: string, session: CachedSession, now: number): Promise<void> {
    const secondsLeft = Math.floor((session.expiresAt - now) / 1000);
    const ttl = Math.min(policy.cacheTtlSeconds, secondsLeft);
    if (ttl < 1) {
      return;
    }
    try {
      await redis.set(cacheKey(tokenHash), JSON.stringify(session), 'EX', ttl);
    } catch (error) {
      logger.warn({ err: error }, 'player session cache write failed');
    }
  }

  async function forget(tokenHashes: readonly string[]): Promise<void> {
    if (tokenHashes.length === 0) {
      return;
    }
    try {
      await redis.del(...tokenHashes.map(cacheKey));
    } catch (error) {
      // The copy expires within cacheTtlSeconds anyway (BE-0003).
      logger.warn({ err: error }, 'player session cache delete failed');
    }
  }

  function isExpired(session: CachedSession, now: number): boolean {
    return now >= session.expiresAt || now - session.lastSeenAt > policy.idleTimeoutMs;
  }

  return {
    policy,

    async start({ playerUserId, userAgent }) {
      const now = clock.now();
      const token = generateToken();
      const expiresAt = new Date(now.getTime() + policy.absoluteLifetimeMs);
      const { id } = await repository.create({
        playerUserId,
        tokenHash: sha256Hex(token),
        csrfTokenHash: hashCsrfToken(deriveCsrfToken(token)),
        userAgent: userAgent === undefined ? null : userAgent.slice(0, 512),
        now,
        expiresAt,
      });
      return { token, sessionId: id, expiresAt };
    },

    async authenticate(token) {
      const tokenHash = sha256Hex(token);
      const now = clock.now().getTime();
      let session = await readCache(tokenHash);
      let isFromDatabase = false;
      if (session === null) {
        const row = await repository.findLiveByTokenHash(tokenHash);
        if (row === null) {
          return null;
        }
        session = toCached(row);
        isFromDatabase = true;
      }
      if (isExpired(session, now)) {
        return null;
      }
      if (now - session.lastSeenAt >= policy.touchIntervalMs) {
        await repository.touch(session.sessionId, new Date(now));
        session = { ...session, lastSeenAt: now };
        await writeCache(tokenHash, session, now);
      } else if (isFromDatabase) {
        await writeCache(tokenHash, session, now);
      }
      return toContext(session);
    },

    async renewToken(sessionId, expiresAt) {
      const token = generateToken();
      const oldTokenHash = await repository.rotate(sessionId, {
        tokenHash: sha256Hex(token),
        csrfTokenHash: hashCsrfToken(deriveCsrfToken(token)),
        now: clock.now(),
      });
      if (oldTokenHash === null) {
        throw new UnauthenticatedError('UNAUTHENTICATED', 'Please log in again.');
      }
      await forget([oldTokenHash]);
      return { token, sessionId, expiresAt };
    },

    async end(sessionId) {
      const tokenHash = await repository.revoke(sessionId, clock.now());
      await forget(tokenHash === null ? [] : [tokenHash]);
    },

    async endByToken(token) {
      const tokenHash = sha256Hex(token);
      if (await repository.revokeByTokenHash(tokenHash, clock.now())) {
        await forget([tokenHash]);
      }
    },

    async endAllOf(playerUserId, exceptSessionId) {
      await forget(await repository.revokeAllOfPlayer(playerUserId, clock.now(), exceptSessionId));
    },

    async refreshAllOf(playerUserId) {
      await forget(await repository.openTokenHashesOf(playerUserId));
    },
  };
}
