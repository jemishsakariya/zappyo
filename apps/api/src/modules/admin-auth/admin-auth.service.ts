/**
 * Signing in and out, and the admin's own sessions (kyp/backend/auth-and-permissions.md sections 2, 3 and 6).
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import type {
  AdminCurrentSession,
  AdminLoginNextStep,
  AdminSessionSummary,
  MyProfile,
  PaginationQuery,
  UpdateMyProfileBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { deriveCsrfToken } from '../../common/auth/csrf-token.js';
import { generateToken, hashPassword, verifyPassword } from '../../common/crypto/index.js';
import { NotFoundError, UnauthenticatedError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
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
  login(input: { email: string; password: string }, context: RequestContext): Promise<LoginResult>;
  currentSession(session: AdminSessionContext, token: string): AdminCurrentSession;
  logout(session: AdminSessionContext, context: RequestContext): Promise<void>;
  listSessions(
    session: AdminSessionContext,
    query: PaginationQuery,
  ): Promise<Page<AdminSessionSummary>>;
  endSession(
    session: AdminSessionContext,
    sessionId: string,
    context: RequestContext,
  ): Promise<void>;
  /** End every session of mine except this one ("Sign out other sessions" on My account). */
  endOtherSessions(session: AdminSessionContext, context: RequestContext): Promise<void>;
  /** Change my own name. Every session of mine shows the new name on its next request. */
  updateProfile(
    session: AdminSessionContext,
    body: UpdateMyProfileBody,
    context: RequestContext,
  ): Promise<MyProfile>;
}

/** Why a sign-in failed. Recorded in the audit log only; the response is always the same. */
type LoginFailure = 'unknown-email' | 'no-password-yet' | 'disabled' | 'locked' | 'wrong-password';

export interface AdminAuthServiceDependencies {
  database: DatabaseClient;
  repository: AdminAuthRepository;
  sessionsRepository: AdminSessionsRepository;
  sessions: AdminSessionService;
  lockout: Lockout;
  audit: AuditLog;
  clock: Clock;
}

export function createAdminAuthService({
  database,
  repository,
  sessionsRepository,
  sessions,
  lockout,
  audit,
  clock,
}: AdminAuthServiceDependencies): AdminAuthService {
  // Checked when the email is unknown, so a wrong email takes as long as a wrong password.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = (): Promise<string> => (dummyHash ??= hashPassword(generateToken()));

  /** Record the failed sign-in, then refuse with the one answer for every reason. */
  async function refuseLogin(
    adminUserId: string | null,
    reason: LoginFailure,
    context: RequestContext,
  ): Promise<never> {
    // The typed email is not recorded: people sometimes type a password into the email field.
    await audit.record({
      adminUserId,
      action: 'auth.login.failed',
      entityType: 'admin_user',
      entityId: adminUserId,
      summary: 'Sign-in refused',
      details: { reason },
      context,
    });
    throw new UnauthenticatedError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
  }

  return {
    async login({ email, password }, context) {
      const admin = await repository.findAdminForLogin(email);
      // The password is always checked, so unknown, locked and wrong all take about as long.
      const check = await verifyPassword(admin?.passwordHash ?? (await getDummyHash()), password);
      if (admin === null) {
        return refuseLogin(null, 'unknown-email', context);
      }
      if (admin.passwordHash === null) {
        return refuseLogin(admin.id, 'no-password-yet', context);
      }
      if (!admin.isActive) {
        return refuseLogin(admin.id, 'disabled', context);
      }
      if (lockout.isLocked(admin.lockedUntil)) {
        // Even the right password is refused, with the same answer as a wrong one.
        return refuseLogin(admin.id, 'locked', context);
      }
      if (!check.valid) {
        await lockout.recordFailure(admin.id, context);
        return refuseLogin(admin.id, 'wrong-password', context);
      }
      if (check.needsRehash) {
        await repository.updatePasswordHash(admin.id, await hashPassword(password));
      }
      // Two-factor is optional (decision 0019): only an admin who turned it on types a code next.
      if (admin.totpEnrolledAt !== null) {
        const pending = await sessions.start({
          adminUserId: admin.id,
          state: 'PENDING_TOTP',
          ip: context.ip,
          userAgent: context.userAgent,
        });
        return { ...pending, next: 'VERIFY_TOTP' };
      }
      const started = await sessions.start({
        adminUserId: admin.id,
        state: 'ACTIVE',
        ip: context.ip,
        userAgent: context.userAgent,
      });
      await repository.recordLogin(admin.id, clock.now());
      await audit.record({
        adminUserId: admin.id,
        action: 'auth.login.succeeded',
        entityType: 'admin_user',
        entityId: admin.id,
        summary: 'Signed in',
        details: { method: 'password' },
        context,
      });
      return { ...started, next: 'SIGNED_IN' };
    },

    currentSession(session, token) {
      return {
        admin: { id: session.adminUserId, email: session.email, displayName: session.displayName },
        state: session.state,
        roles: [...session.roles],
        permissions: [...session.permissions],
        csrfToken: deriveCsrfToken(token),
        expiresAt: session.expiresAt.toISOString(),
        idleTimeoutSeconds: Math.round(sessions.policy.idleTimeoutMs / 1000),
      };
    },

    async logout(session, context) {
      await sessions.end(session.sessionId);
      await audit.record({
        adminUserId: session.adminUserId,
        action: 'auth.logout',
        entityType: 'admin_session',
        entityId: session.sessionId,
        summary: 'Signed out',
        context,
      });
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

    async endSession(session, sessionId, context) {
      const own = await sessionsRepository.findOpenOfAdmin(sessionId, session.adminUserId);
      if (own === null) {
        throw new NotFoundError('NOT_FOUND', 'This session does not exist or has already ended.');
      }
      await sessions.end(sessionId);
      await audit.record({
        adminUserId: session.adminUserId,
        action: 'auth.session.ended',
        entityType: 'admin_session',
        entityId: sessionId,
        summary: 'Ended one of their other sessions',
        context,
      });
    },

    async endOtherSessions(session, context) {
      await sessions.endAllOf(session.adminUserId, session.sessionId);
      await audit.record({
        adminUserId: session.adminUserId,
        action: 'auth.session.others_ended',
        entityType: 'admin_user',
        entityId: session.adminUserId,
        summary: 'Signed out their other sessions',
        context,
      });
    },

    async updateProfile(session, { displayName }, context) {
      if (displayName !== session.displayName) {
        await runInTransaction(database, async (transaction) => {
          await repository.updateDisplayName(transaction, session.adminUserId, displayName);
          await audit.record(
            {
              adminUserId: session.adminUserId,
              action: 'auth.profile.updated',
              entityType: 'admin_user',
              entityId: session.adminUserId,
              summary: 'Changed their name',
              details: { before: { displayName: session.displayName }, after: { displayName } },
              context,
            },
            transaction,
          );
        });
        // The cached copies hold the old name.
        await sessions.refreshAllOf([session.adminUserId]);
      }
      return { displayName };
    },
  };
}
