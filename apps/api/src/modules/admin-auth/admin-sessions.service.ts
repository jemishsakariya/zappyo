/**
 * Admin sessions (kyp/backend/auth-and-permissions.md section 3, decision BE-0003). PostgreSQL holds every
 * session; Redis holds a copy for 60 seconds so most requests never touch the database. Only hashes of
 * the session token and of the CSRF token are stored, in both places.
 */
import type { AdminSessionState, PermissionKey } from '@zappyo/validation';
import { PermissionKeySchema } from '@zappyo/validation';
import type { Logger } from 'pino';
import { z } from 'zod';

import type {
  AdminSessionAuthenticator,
  AdminSessionContext,
} from '../../common/auth/admin-session.js';
import { deriveCsrfToken, hashCsrfToken } from '../../common/auth/csrf-token.js';
import type { RedisClient, RedisKeys } from '../../common/cache/redis.js';
import { generateToken, sha256Hex, type IpHasher } from '../../common/crypto/index.js';
import { UnauthenticatedError } from '../../common/errors/index.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminSessionsRepository, SessionWithAdmin } from './admin-sessions.repository.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Defaults from auth-and-permissions.md section 3. The settings engine (P1-BE-21) may change them. */
export interface AdminSessionPolicy {
  /** A full session ends after this long without a request. */
  idleTimeoutMs: number;
  /** A full session ends this long after two-factor succeeded, however active it is. */
  absoluteLifetimeMs: number;
  /** A session waiting for two-factor ends this long after the password was accepted. */
  pendingLifetimeMs: number;
  /** `last_seen_at` is written at most this often. */
  touchIntervalMs: number;
  /** How long the Redis copy lives. */
  cacheTtlSeconds: number;
}

export const DEFAULT_ADMIN_SESSION_POLICY: AdminSessionPolicy = {
  idleTimeoutMs: 2 * HOUR,
  absoluteLifetimeMs: 12 * HOUR,
  pendingLifetimeMs: 10 * MINUTE,
  touchIntervalMs: MINUTE,
  cacheTtlSeconds: 60,
};

/** The Redis copy. Dates are milliseconds so the value round-trips through JSON. */
const CachedSessionSchema = z.object({
  sessionId: z.string(),
  adminUserId: z.string(),
  email: z.string(),
  displayName: z.string(),
  state: z.enum(['PENDING_ENROLMENT', 'PENDING_TOTP', 'ACTIVE']),
  roles: z.array(z.object({ key: z.string(), name: z.string() })),
  permissions: z.array(PermissionKeySchema),
  csrfTokenHash: z.string(),
  expiresAt: z.number(),
  lastSeenAt: z.number(),
});
type CachedSession = z.infer<typeof CachedSessionSchema>;

export interface StartedSession {
  /** The raw token for the cookie. Never stored. */
  token: string;
  sessionId: string;
  expiresAt: Date;
}

export interface AdminSessionService extends AdminSessionAuthenticator {
  start(input: {
    adminUserId: string;
    state: AdminSessionState;
    ip: string;
    userAgent: string | undefined;
  }): Promise<StartedSession>;
  /**
   * Turn a session that passed two-factor into a full session with a new token (the old token stops
   * working at once). Its 12-hour lifetime starts now.
   */
  activate(sessionId: string): Promise<StartedSession>;
  /**
   * Give a full session a new token, keeping its expiry (after a password change). The old token stops
   * working at once.
   */
  renewToken(sessionId: string, expiresAt: Date): Promise<StartedSession>;
  /** End one session at once (database and cache). */
  end(sessionId: string): Promise<void>;
  /** End every session of an admin at once, except `exceptSessionId`. */
  endAllOf(adminUserId: string, exceptSessionId?: string): Promise<void>;
  /** Remove cached copies so the next request reloads roles and permissions from the database. */
  forget(tokenHashes: readonly string[]): Promise<void>;
  /** Make every open session of these admins reload its roles and permissions on the next request. */
  refreshAllOf(adminUserIds: readonly string[]): Promise<void>;
  readonly policy: AdminSessionPolicy;
}

export interface AdminSessionServiceDependencies {
  repository: AdminSessionsRepository;
  redis: RedisClient;
  keys: RedisKeys;
  logger: Logger;
  clock: Clock;
  hashIp: IpHasher;
  policy?: AdminSessionPolicy;
}

function toCached(row: SessionWithAdmin): CachedSession {
  const roles = row.adminUser.roles.map((link) => link.role);
  const permissions = new Set<PermissionKey>();
  for (const role of roles) {
    for (const entry of role.permissions) {
      const parsed = PermissionKeySchema.safeParse(entry.permission.key);
      if (parsed.success) {
        permissions.add(parsed.data);
      }
    }
  }
  return {
    sessionId: row.id,
    adminUserId: row.adminUser.id,
    email: row.adminUser.email,
    displayName: row.adminUser.displayName,
    state: row.state,
    roles: roles
      .map((role) => ({ key: role.key, name: role.name }))
      .toSorted((a, b) => a.key.localeCompare(b.key)),
    permissions: [...permissions].toSorted(),
    csrfTokenHash: row.csrfTokenHash,
    expiresAt: row.expiresAt.getTime(),
    lastSeenAt: row.lastSeenAt.getTime(),
  };
}

function toContext(cached: CachedSession): AdminSessionContext {
  return {
    sessionId: cached.sessionId,
    adminUserId: cached.adminUserId,
    email: cached.email,
    displayName: cached.displayName,
    state: cached.state,
    roles: cached.roles,
    permissions: cached.permissions,
    csrfTokenHash: cached.csrfTokenHash,
    expiresAt: new Date(cached.expiresAt),
  };
}

export function createAdminSessionService({
  repository,
  redis,
  keys,
  logger,
  clock,
  hashIp,
  policy = DEFAULT_ADMIN_SESSION_POLICY,
}: AdminSessionServiceDependencies): AdminSessionService {
  const cacheKey = (tokenHash: string): string => keys.key('sess:admin', tokenHash);

  async function readCache(tokenHash: string): Promise<CachedSession | null> {
    try {
      const raw = await redis.get(cacheKey(tokenHash));
      if (raw === null) {
        return null;
      }
      const parsed = CachedSessionSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      logger.warn({ err: error }, 'admin session cache read failed; using the database');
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
      logger.warn({ err: error }, 'admin session cache write failed');
    }
  }

  /** A new token for a session that becomes (or stays) `ACTIVE`; the old token is forgotten at once. */
  async function rotateToken(
    sessionId: string,
    now: Date,
    expiresAt: Date,
  ): Promise<StartedSession> {
    const token = generateToken();
    const oldTokenHash = await repository.rotate(sessionId, {
      tokenHash: sha256Hex(token),
      csrfTokenHash: hashCsrfToken(deriveCsrfToken(token)),
      state: 'ACTIVE',
      now,
      expiresAt,
    });
    if (oldTokenHash === null) {
      throw new UnauthenticatedError('UNAUTHENTICATED', 'Please sign in again.');
    }
    await forget([oldTokenHash]);
    return { token, sessionId, expiresAt };
  }

  async function forget(tokenHashes: readonly string[]): Promise<void> {
    if (tokenHashes.length === 0) {
      return;
    }
    try {
      await redis.del(...tokenHashes.map(cacheKey));
    } catch (error) {
      // The copy expires within cacheTtlSeconds anyway (BE-0003).
      logger.warn({ err: error }, 'admin session cache delete failed');
    }
  }

  function isExpired(session: CachedSession, now: number): boolean {
    if (now >= session.expiresAt) {
      return true;
    }
    return session.state === 'ACTIVE' && now - session.lastSeenAt > policy.idleTimeoutMs;
  }

  return {
    policy,

    async start({ adminUserId, state, ip, userAgent }) {
      const now = clock.now();
      const token = generateToken();
      const lifetime = state === 'ACTIVE' ? policy.absoluteLifetimeMs : policy.pendingLifetimeMs;
      const expiresAt = new Date(now.getTime() + lifetime);
      const { id } = await repository.create({
        adminUserId,
        tokenHash: sha256Hex(token),
        csrfTokenHash: hashCsrfToken(deriveCsrfToken(token)),
        state,
        ipHash: hashIp(ip),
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

    activate(sessionId) {
      const now = clock.now();
      return rotateToken(sessionId, now, new Date(now.getTime() + policy.absoluteLifetimeMs));
    },

    renewToken(sessionId, expiresAt) {
      return rotateToken(sessionId, clock.now(), expiresAt);
    },

    async end(sessionId) {
      const tokenHash = await repository.revoke(sessionId, clock.now());
      await forget(tokenHash === null ? [] : [tokenHash]);
    },

    async endAllOf(adminUserId, exceptSessionId) {
      await forget(await repository.revokeAllOfAdmin(adminUserId, clock.now(), exceptSessionId));
    },

    forget,

    async refreshAllOf(adminUserIds) {
      await forget(await repository.openTokenHashesOf(adminUserIds));
    },
  };
}
