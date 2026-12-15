/**
 * Database queries for player sessions. The only file of the player session code that uses Prisma.
 */
import type { DatabaseClient } from '@zappyo/database';

export interface NewPlayerSession {
  playerUserId: string;
  tokenHash: string;
  csrfTokenHash: string;
  userAgent: string | null;
  now: Date;
  expiresAt: Date;
}

/** A session with the facts about its player that requests need. */
export interface SessionWithPlayer {
  id: string;
  csrfTokenHash: string;
  lastSeenAt: Date;
  expiresAt: Date;
  playerUser: {
    id: string;
    email: string;
    displayName: string;
    emailVerifiedAt: Date | null;
    /** As stored; read it with `playerPreferencesOf`. */
    preferences: unknown;
  };
}

export interface PlayerSessionsRepository {
  create(session: NewPlayerSession): Promise<{ id: string }>;
  /** Not ended and its player is active and not deleted. Expiry is checked by the caller with its clock. */
  findLiveByTokenHash(tokenHash: string): Promise<SessionWithPlayer | null>;
  touch(sessionId: string, now: Date): Promise<void>;
  /** End one session. Returns its token hash, or `null` when it was already ended or does not exist. */
  revoke(sessionId: string, now: Date): Promise<string | null>;
  /** End one session by its token hash. Returns `true` when an open session was ended. */
  revokeByTokenHash(tokenHash: string, now: Date): Promise<boolean>;
  /** End every open session of a player, except `exceptSessionId`. Returns the ended token hashes. */
  revokeAllOfPlayer(playerUserId: string, now: Date, exceptSessionId?: string): Promise<string[]>;
  /** Token hashes of the open sessions of a player. */
  openTokenHashesOf(playerUserId: string): Promise<string[]>;
  /** Give an open session a new token. Returns the old token hash, or `null` when it is no longer open. */
  rotate(
    sessionId: string,
    change: { tokenHash: string; csrfTokenHash: string; now: Date },
  ): Promise<string | null>;
}

const WITH_PLAYER = {
  playerUser: {
    select: { id: true, email: true, displayName: true, emailVerifiedAt: true, preferences: true },
  },
} as const;

export function createPlayerSessionsRepository(database: DatabaseClient): PlayerSessionsRepository {
  const live = { revokedAt: null, playerUser: { isActive: true, deletedAt: null } } as const;

  return {
    async create(session) {
      return database.playerSession.create({
        data: {
          playerUserId: session.playerUserId,
          tokenHash: session.tokenHash,
          csrfTokenHash: session.csrfTokenHash,
          userAgent: session.userAgent,
          lastSeenAt: session.now,
          expiresAt: session.expiresAt,
        },
        select: { id: true },
      });
    },

    async findLiveByTokenHash(tokenHash) {
      return database.playerSession.findFirst({
        where: { tokenHash, ...live },
        select: {
          id: true,
          csrfTokenHash: true,
          lastSeenAt: true,
          expiresAt: true,
          ...WITH_PLAYER,
        },
      });
    },

    async touch(sessionId, now) {
      await database.playerSession.update({ where: { id: sessionId }, data: { lastSeenAt: now } });
    },

    async revoke(sessionId, now) {
      const session = await database.playerSession.findFirst({
        where: { id: sessionId, revokedAt: null },
        select: { tokenHash: true },
      });
      if (session === null) {
        return null;
      }
      await database.playerSession.update({ where: { id: sessionId }, data: { revokedAt: now } });
      return session.tokenHash;
    },

    async revokeByTokenHash(tokenHash, now) {
      const { count } = await database.playerSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: now },
      });
      return count > 0;
    },

    async revokeAllOfPlayer(playerUserId, now, exceptSessionId) {
      const where = {
        playerUserId,
        revokedAt: null,
        ...(exceptSessionId === undefined ? {} : { id: { not: exceptSessionId } }),
      };
      const sessions = await database.playerSession.findMany({
        where,
        select: { tokenHash: true },
      });
      await database.playerSession.updateMany({ where, data: { revokedAt: now } });
      return sessions.map((session) => session.tokenHash);
    },

    async openTokenHashesOf(playerUserId) {
      const sessions = await database.playerSession.findMany({
        where: { playerUserId, revokedAt: null },
        select: { tokenHash: true },
      });
      return sessions.map((session) => session.tokenHash);
    },

    async rotate(sessionId, change) {
      const session = await database.playerSession.findFirst({
        where: { id: sessionId, revokedAt: null },
        select: { tokenHash: true },
      });
      if (session === null) {
        return null;
      }
      const { count } = await database.playerSession.updateMany({
        where: { id: sessionId, tokenHash: session.tokenHash, revokedAt: null },
        data: {
          tokenHash: change.tokenHash,
          csrfTokenHash: change.csrfTokenHash,
          lastSeenAt: change.now,
        },
      });
      return count === 1 ? session.tokenHash : null;
    },
  };
}
