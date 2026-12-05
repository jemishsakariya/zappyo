/**
 * Signing in and out, and the admin's own sessions (kyp/backend/auth-and-permissions.md sections 2, 3 and 6).
 */
import type {
  AdminCurrentSession,
  AdminLoginNextStep,
  AdminSessionSummary,
  PaginationQuery,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { deriveCsrfToken } from '../../common/auth/csrf-token.js';
import { generateToken, hashPassword, verifyPassword } from '../../common/crypto/index.js';
import { NotFoundError, UnauthenticatedError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminAuthRepository } from './admin-auth.repository.js';
import type { AdminSessionsRepository } from './admin-sessions.repository.js';
import type { AdminSessionService, StartedSession } from './admin-sessions.service.js';
import type { Lockout } from './lockout.js';

/** One message for every login failure, so a response never tells which part was wrong. */
const INVALID_CREDENTIALS_MESSAGE = 'The email or password is not right.';

export interface LoginResult extends StartedSession {
  next: AdminLoginNextStep;
}

export interface AdminAuthService {
  login(input: {
    email: string;
    password: string;
    ip: string;
    userAgent: string | undefined;
  }): Promise<LoginResult>;
  currentSession(session: AdminSessionContext, token: string): AdminCurrentSession;
  logout(session: AdminSessionContext): Promise<void>;
  listSessions(
    session: AdminSessionContext,
    query: PaginationQuery,
  ): Promise<Page<AdminSessionSummary>>;
  endSession(session: AdminSessionContext, sessionId: string): Promise<void>;
}

export interface AdminAuthServiceDependencies {
  repository: AdminAuthRepository;
  sessionsRepository: AdminSessionsRepository;
  sessions: AdminSessionService;
  lockout: Lockout;
  clock: Clock;
}

export function createAdminAuthService({
  repository,
  sessionsRepository,
  sessions,
  lockout,
  clock,
}: AdminAuthServiceDependencies): AdminAuthService {
  // Checked when the email is unknown, so a wrong email takes as long as a wrong password.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = (): Promise<string> => (dummyHash ??= hashPassword(generateToken()));

  return {
    async login({ email, password, ip, userAgent }) {
      const admin = await repository.findAdminForLogin(email);
      // The password is always checked, so unknown, locked and wrong all take about as long.
      const check = await verifyPassword(admin?.passwordHash ?? (await getDummyHash()), password);
      if (admin === null || admin.passwordHash === null || !admin.isActive) {
        throw new UnauthenticatedError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }
      if (lockout.isLocked(admin.lockedUntil)) {
        // Even the right password is refused, with the same answer as a wrong one.
        throw new UnauthenticatedError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }
      if (!check.valid) {
        await lockout.recordFailure(admin.id);
        throw new UnauthenticatedError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }
      if (check.needsRehash) {
        await repository.updatePasswordHash(admin.id, await hashPassword(password));
      }
      const isEnrolled = admin.totpEnrolledAt !== null;
      const started = await sessions.start({
        adminUserId: admin.id,
        state: isEnrolled ? 'PENDING_TOTP' : 'PENDING_ENROLMENT',
        ip,
        userAgent,
      });
      return { ...started, next: isEnrolled ? 'VERIFY_TOTP' : 'ENROL_TOTP' };
    },

    currentSession(session, token) {
      return {
        admin: { id: session.adminUserId, email: session.email, displayName: session.displayName },
        state: session.state,
        roles: [...session.roles],
        permissions: [...session.permissions],
        csrfToken: deriveCsrfToken(token),
        expiresAt: session.expiresAt.toISOString(),
      };
    },

    async logout(session) {
      await sessions.end(session.sessionId);
    },

    async listSessions(session, query) {
      const now = clock.now().getTime();
      return paginate(query, async (window) => {
        const { items, total } = await sessionsRepository.listOpen(
          session.adminUserId,
          { expiresAfter: new Date(now), seenAfter: new Date(now - sessions.policy.idleTimeoutMs) },
          window,
        );
        return {
          total,
          items: items.map((item) => ({
            id: item.id,
            state: item.state,
            userAgent: item.userAgent,
            createdAt: item.createdAt.toISOString(),
            lastSeenAt: item.lastSeenAt.toISOString(),
            expiresAt: item.expiresAt.toISOString(),
            isCurrent: item.id === session.sessionId,
          })),
        };
      });
    },

    async endSession(session, sessionId) {
      const own = await sessionsRepository.findOpenOfAdmin(sessionId, session.adminUserId);
      if (own === null) {
        throw new NotFoundError('NOT_FOUND', 'This session does not exist or has already ended.');
      }
      await sessions.end(sessionId);
    },
  };
}
