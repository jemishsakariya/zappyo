/**
 * Forgotten, reset and changed admin passwords, and accepting an invite
 * (kyp/backend/auth-and-permissions.md sections 2, 3 and 9).
 *
 * - "Forgot" always gives the same answer, so it never tells who has an account. Only an active account
 *   that already has a password gets a 30-minute link; it is also limited per email.
 * - "Reset" takes a reset or invite token once. It saves the password, clears the lockout and ends every
 *   session. It never signs the admin in: they sign in with the new password and two-factor as usual.
 * - "Change" needs the current password (wrong ones count toward the lockout). It ends every other session
 *   and gives this session a new token.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import type { ForgotPasswordResult } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  generateToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../common/crypto/index.js';
import type { EmailOutbox } from '../../common/email/index.js';
import { UnauthenticatedError, ValidationError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { RateLimiter } from '../../common/rate-limit/rate-limiter.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminSessionService, StartedSession } from './admin-sessions.service.js';
import type { Lockout } from './lockout.js';
import type { PasswordRepository } from './password.repository.js';

export const RESET_LINK_LIFETIME_MS = 30 * 60 * 1000;

/** The one answer to "forgot password", whether the email has an account or not. */
export const FORGOT_PASSWORD_ANSWER: ForgotPasswordResult = {
  message: 'If an admin account uses this email, we have sent it a link to set a new password.',
};

const INVALID_TOKEN_MESSAGE = 'This link has expired or was already used. Ask for a new one.';

export interface PasswordService {
  forgot(email: string, context: RequestContext): Promise<ForgotPasswordResult>;
  reset(input: { token: string; password: string }, context: RequestContext): Promise<void>;
  /** Returns the session's new token; the old one stops working. */
  change(
    session: AdminSessionContext,
    input: { currentPassword: string; newPassword: string },
    context: RequestContext,
  ): Promise<StartedSession>;
}

export interface PasswordServiceDependencies {
  database: DatabaseClient;
  repository: PasswordRepository;
  sessions: AdminSessionService;
  lockout: Lockout;
  audit: AuditLog;
  emailOutbox: EmailOutbox;
  rateLimiter: RateLimiter;
  logger: Logger;
  clock: Clock;
  /** The admin panel origin: reset links point there. */
  adminOrigin: string;
}

export function createPasswordService({
  database,
  repository,
  sessions,
  lockout,
  audit,
  emailOutbox,
  rateLimiter,
  logger,
  clock,
  adminOrigin,
}: PasswordServiceDependencies): PasswordService {
  return {
    async forgot(email, context) {
      // Per email as well as per IP, so one address cannot be flooded from many places.
      await rateLimiter.consume('password-reset', `email:${email}`);
      const admin = await repository.findAdminByEmail(email);
      if (admin === null || !admin.isActive || admin.passwordHash === null) {
        // An invited admin has no password yet: "Resend invite" is the way for them.
        return FORGOT_PASSWORD_ANSWER;
      }

      const token = generateToken();
      const expiresAt = new Date(clock.now().getTime() + RESET_LINK_LIFETIME_MS);
      const tokenId = await runInTransaction(database, async (transaction) => {
        const created = await repository.replaceResetToken(transaction, {
          adminUserId: admin.id,
          tokenHash: sha256Hex(token),
          expiresAt,
        });
        await audit.record(
          {
            adminUserId: admin.id,
            action: 'auth.password.reset_requested',
            entityType: 'admin_user',
            entityId: admin.id,
            summary: 'Asked for a password reset link',
            context,
          },
          transaction,
        );
        return created.id;
      });

      const resetUrl = new URL('/reset-password', adminOrigin);
      resetUrl.searchParams.set('token', token);
      // Not awaited: the answer must not wait on (or reveal) the queue. A failure is only logged.
      emailOutbox
        .send(
          {
            template: 'admin-password-reset',
            to: admin.email,
            dedupeKey: `admin-password-reset:${tokenId}`,
            variables: {
              displayName: admin.displayName,
              resetUrl: resetUrl.toString(),
              expiresAt: expiresAt.toISOString(),
            },
          },
          { requestId: context.requestId },
        )
        .catch((error: unknown) => {
          logger.error({ err: error, adminUserId: admin.id }, 'reset email could not be queued');
        });
      return FORGOT_PASSWORD_ANSWER;
    },

    async reset({ token, password }, context) {
      const now = clock.now();
      const found = await repository.findUsableToken(sha256Hex(token), now);
      if (found === null) {
        throw new ValidationError('INVALID_TOKEN', INVALID_TOKEN_MESSAGE);
      }
      const passwordHash = await hashPassword(password);
      const isInvite = found.purpose === 'INVITE';
      await runInTransaction(database, async (transaction) => {
        // Claimed inside the transaction: of two requests with the same token, only one gets here.
        if (!(await repository.useToken(transaction, found.id, now))) {
          throw new ValidationError('INVALID_TOKEN', INVALID_TOKEN_MESSAGE);
        }
        await repository.setPassword(transaction, found.adminUserId, { passwordHash, now });
        await audit.record(
          {
            adminUserId: found.adminUserId,
            action: isInvite ? 'auth.invite.accepted' : 'auth.password.reset',
            entityType: 'admin_user',
            entityId: found.adminUserId,
            summary: isInvite ? 'Accepted the invite and set a password' : 'Reset the password',
            context,
          },
          transaction,
        );
      });
      // Whoever knew the old password is signed out everywhere.
      await sessions.endAllOf(found.adminUserId);
    },

    async change(session, { currentPassword, newPassword }, context) {
      const state = await repository.findPasswordState(session.adminUserId);
      if (state === null) {
        throw new UnauthenticatedError('UNAUTHENTICATED', 'Please sign in again.');
      }
      const check = await verifyPassword(state.passwordHash ?? '', currentPassword);
      const isLocked = lockout.isLocked(state.lockedUntil);
      if (isLocked || !check.valid) {
        if (!isLocked) {
          await lockout.recordFailure(session.adminUserId, context);
        }
        await audit.record({
          adminUserId: session.adminUserId,
          action: 'auth.password.change_failed',
          entityType: 'admin_user',
          entityId: session.adminUserId,
          summary: 'Password change refused: the current password was not right',
          context,
        });
        throw new UnauthenticatedError(
          'INVALID_CREDENTIALS',
          'Your current password is not right.',
        );
      }
      if (newPassword === currentPassword) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'Choose a new password that is different from the current one.',
        );
      }

      const passwordHash = await hashPassword(newPassword);
      await runInTransaction(database, async (transaction) => {
        await repository.setPassword(transaction, session.adminUserId, {
          passwordHash,
          now: clock.now(),
        });
        await audit.record(
          {
            adminUserId: session.adminUserId,
            action: 'auth.password.changed',
            entityType: 'admin_user',
            entityId: session.adminUserId,
            summary: 'Changed the password',
            context,
          },
          transaction,
        );
      });
      await sessions.endAllOf(session.adminUserId, session.sessionId);
      return sessions.renewToken(session.sessionId, session.expiresAt);
    },
  };
}
