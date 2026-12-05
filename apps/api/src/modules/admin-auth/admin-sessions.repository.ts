/**
 * Database queries for admin sessions. The only file of the session code that uses Prisma.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { AdminSessionState } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export interface NewAdminSession {
  adminUserId: string;
  tokenHash: string;
  csrfTokenHash: string;
  state: AdminSessionState;
  ipHash: string | null;
  userAgent: string | null;
  now: Date;
  expiresAt: Date;
}

/** A session with its admin, the admin's roles and each role's permission keys. */
export interface SessionWithAdmin {
  id: string;
  state: AdminSessionState;
  csrfTokenHash: string;
  lastSeenAt: Date;
  expiresAt: Date;
  adminUser: {
    id: string;
    email: string;
    displayName: string;
    roles: Array<{
      role: { key: string; name: string; permissions: Array<{ permission: { key: string } }> };
    }>;
  };
}

export interface OpenSessionRow {
  id: string;
  state: AdminSessionState;
  userAgent: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}

export interface AdminSessionsRepository {
  create(session: NewAdminSession): Promise<{ id: string }>;
  /** Not ended and its admin is active and not deleted. Expiry is checked by the caller with its clock. */
  findLiveByTokenHash(tokenHash: string): Promise<SessionWithAdmin | null>;
  touch(sessionId: string, now: Date): Promise<void>;
  /** End one session. Returns its token hash, or `null` when it was already ended or does not exist. */
  revoke(sessionId: string, now: Date): Promise<string | null>;
  /** End every open session of an admin, except `exceptSessionId`. Returns the ended token hashes. */
  revokeAllOfAdmin(adminUserId: string, now: Date, exceptSessionId?: string): Promise<string[]>;
  /** Token hashes of the open sessions of these admins. */
  openTokenHashesOf(adminUserIds: readonly string[]): Promise<string[]>;
  /** Open sessions of an admin that have not expired, newest first. */
  listOpen(
    adminUserId: string,
    notBefore: { expiresAfter: Date; seenAfter: Date },
    window: PageWindow,
  ): Promise<{ items: OpenSessionRow[]; total: number }>;
  findOpenOfAdmin(sessionId: string, adminUserId: string): Promise<{ id: string } | null>;
  /**
   * Give an open session a new token and state (after two-factor). Returns the old token hash, or `null`
   * when the session is no longer open.
   */
  rotate(
    sessionId: string,
    change: {
      tokenHash: string;
      csrfTokenHash: string;
      state: AdminSessionState;
      now: Date;
      expiresAt: Date;
    },
  ): Promise<string | null>;
}

const WITH_ADMIN_AND_PERMISSIONS = {
  adminUser: {
    select: {
      id: true,
      email: true,
      displayName: true,
      roles: {
        select: {
          role: {
            select: {
              key: true,
              name: true,
              permissions: { select: { permission: { select: { key: true } } } },
            },
          },
        },
      },
    },
  },
} as const;

export function createAdminSessionsRepository(database: DatabaseClient): AdminSessionsRepository {
  const live = { revokedAt: null, adminUser: { isActive: true, deletedAt: null } } as const;

  return {
    async create(session) {
      return database.adminSession.create({
        data: {
          adminUserId: session.adminUserId,
          tokenHash: session.tokenHash,
          csrfTokenHash: session.csrfTokenHash,
          state: session.state,
          ipHash: session.ipHash,
          userAgent: session.userAgent,
          lastSeenAt: session.now,
          expiresAt: session.expiresAt,
        },
        select: { id: true },
      });
    },

    async findLiveByTokenHash(tokenHash) {
      return database.adminSession.findFirst({
        where: { tokenHash, ...live },
        include: WITH_ADMIN_AND_PERMISSIONS,
      });
    },

    async touch(sessionId, now) {
      await database.adminSession.update({ where: { id: sessionId }, data: { lastSeenAt: now } });
    },

    async revoke(sessionId, now) {
      const session = await database.adminSession.findFirst({
        where: { id: sessionId, revokedAt: null },
        select: { tokenHash: true },
      });
      if (session === null) {
        return null;
      }
      await database.adminSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
      return session.tokenHash;
    },

    async revokeAllOfAdmin(adminUserId, now, exceptSessionId) {
      const where = {
        adminUserId,
        revokedAt: null,
        ...(exceptSessionId === undefined ? {} : { id: { not: exceptSessionId } }),
      };
      const sessions = await database.adminSession.findMany({ where, select: { tokenHash: true } });
      await database.adminSession.updateMany({ where, data: { revokedAt: now } });
      return sessions.map((session) => session.tokenHash);
    },

    async openTokenHashesOf(adminUserIds) {
      if (adminUserIds.length === 0) {
        return [];
      }
      const sessions = await database.adminSession.findMany({
        where: { adminUserId: { in: [...adminUserIds] }, revokedAt: null },
        select: { tokenHash: true },
      });
      return sessions.map((session) => session.tokenHash);
    },

    async listOpen(adminUserId, notBefore, window) {
      const where = {
        adminUserId,
        revokedAt: null,
        expiresAt: { gt: notBefore.expiresAfter },
        lastSeenAt: { gt: notBefore.seenAfter },
      };
      const [items, total] = await database.$transaction([
        database.adminSession.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: window.skip,
          take: window.take,
          select: {
            id: true,
            state: true,
            userAgent: true,
            createdAt: true,
            lastSeenAt: true,
            expiresAt: true,
          },
        }),
        database.adminSession.count({ where }),
      ]);
      return { items, total };
    },

    async rotate(sessionId, change) {
      const session = await database.adminSession.findFirst({
        where: { id: sessionId, revokedAt: null },
        select: { tokenHash: true },
      });
      if (session === null) {
        return null;
      }
      const { count } = await database.adminSession.updateMany({
        where: { id: sessionId, tokenHash: session.tokenHash, revokedAt: null },
        data: {
          tokenHash: change.tokenHash,
          csrfTokenHash: change.csrfTokenHash,
          state: change.state,
          lastSeenAt: change.now,
          expiresAt: change.expiresAt,
        },
      });
      return count === 1 ? session.tokenHash : null;
    },

    async findOpenOfAdmin(sessionId, adminUserId) {
      return database.adminSession.findFirst({
        where: { id: sessionId, adminUserId, revokedAt: null },
        select: { id: true },
      });
    },
  };
}
