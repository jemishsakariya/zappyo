/**
 * Two-factor sign-in with TOTP and recovery codes (kyp/backend/auth-and-permissions.md sections 6 and 7).
 *
 * - Enrol creates a new secret and keeps it as "pending" until a first code confirms it.
 * - Confirm turns the pending secret into the real one, returns ten recovery codes once and, for a session
 *   waiting for enrolment, makes the session full with a new token. Re-enrolling from a full session ends
 *   the admin's other sessions.
 * - Verify accepts a six-digit code (each 30-second step only once) or an unused recovery code, then makes
 *   the session full with a new token.
 * - Wrong codes and wrong passwords count toward the account lockout (lockout.ts); while the account is
 *   locked every code is refused with the same answer as a wrong one.
 */
import type { RecoveryCodes, TotpEnrolment, TotpVerifyResult } from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  createRecoveryCodes,
  createTotpSecret,
  hashRecoveryCode,
  matchTotpCode,
  totpUri,
  verifyPassword,
  type SecretBox,
} from '../../common/crypto/index.js';
import { ConflictError, UnauthenticatedError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminAuthRepository, AdminTotpState } from './admin-auth.repository.js';
import type { AdminSessionService, StartedSession } from './admin-sessions.service.js';
import type { Lockout } from './lockout.js';

const WRONG_CODE_MESSAGE = 'The code is not right.';

export interface ConfirmResult extends RecoveryCodes {
  /** The new full session, when the confirming session was waiting for enrolment. */
  activated: StartedSession | null;
}

/** A passed two-factor step: the full session, and what the sign-in screen tells the admin. */
export interface VerifyResult {
  activated: StartedSession;
  method: TotpVerifyResult['method'];
  recoveryCodesLeft: number;
}

export interface TotpService {
  enrol(session: AdminSessionContext): Promise<TotpEnrolment>;
  confirm(
    session: AdminSessionContext,
    code: string,
    context: RequestContext,
  ): Promise<ConfirmResult>;
  verify(
    session: AdminSessionContext,
    code: string,
    context: RequestContext,
  ): Promise<VerifyResult>;
  regenerateRecoveryCodes(
    session: AdminSessionContext,
    password: string,
    context: RequestContext,
  ): Promise<RecoveryCodes>;
}

export interface TotpServiceDependencies {
  repository: AdminAuthRepository;
  sessions: AdminSessionService;
  secretBox: SecretBox;
  lockout: Lockout;
  audit: AuditLog;
  clock: Clock;
}

export function createTotpService({
  repository,
  sessions,
  secretBox,
  lockout,
  audit,
  clock,
}: TotpServiceDependencies): TotpService {
  /** An admin who still has to type their code may not set up a new secret. */
  function refuseWhileVerifying(session: AdminSessionContext): void {
    if (session.state === 'PENDING_TOTP') {
      throw new UnauthenticatedError(
        'TOTP_REQUIRED',
        'Please finish signing in with your two-factor code.',
      );
    }
  }

  async function loadState(session: AdminSessionContext): Promise<AdminTotpState> {
    const state = await repository.findTotpState(session.adminUserId);
    if (state === null) {
      throw new UnauthenticatedError('UNAUTHENTICATED', 'Please sign in.');
    }
    return state;
  }

  function wrongCode(): never {
    throw new UnauthenticatedError('INVALID_CREDENTIALS', WRONG_CODE_MESSAGE);
  }

  /** Record a wrong code and count it toward the lockout, then refuse. */
  async function refuseCode(
    session: AdminSessionContext,
    method: 'totp' | 'recovery-code',
    context: RequestContext,
  ): Promise<never> {
    await audit.record({
      adminUserId: session.adminUserId,
      action: 'auth.two_factor.failed',
      entityType: 'admin_user',
      entityId: session.adminUserId,
      summary: 'Wrong two-factor code',
      details: { method },
      context,
    });
    await lockout.recordFailure(session.adminUserId, context);
    return wrongCode();
  }

  async function recordSignIn(
    session: AdminSessionContext,
    method: 'totp' | 'recovery-code' | 'enrolment',
    context: RequestContext,
  ): Promise<void> {
    await audit.record({
      adminUserId: session.adminUserId,
      action: 'auth.login.succeeded',
      entityType: 'admin_user',
      entityId: session.adminUserId,
      summary: 'Signed in',
      details: { method },
      context,
    });
  }

  function newRecoveryCodes(): { codes: string[]; hashes: string[] } {
    const codes = createRecoveryCodes();
    return { codes, hashes: codes.map(hashRecoveryCode) };
  }

  return {
    async enrol(session) {
      refuseWhileVerifying(session);
      const state = await loadState(session);
      const secret = createTotpSecret();
      await repository.setPendingTotpSecret(session.adminUserId, secretBox.encryptSecret(secret));
      return { secret, otpauthUrl: totpUri(secret, state.email) };
    },

    async confirm(session, code, context) {
      refuseWhileVerifying(session);
      const state = await loadState(session);
      if (state.totpPendingSecretEncrypted === null) {
        throw new ConflictError('INVALID_STATE_TRANSITION', 'Start the two-factor setup first.');
      }
      if (lockout.isLocked(state.lockedUntil)) {
        wrongCode();
      }
      const now = clock.now();
      const step = matchTotpCode(
        secretBox.decryptSecret(state.totpPendingSecretEncrypted),
        code,
        now,
      );
      if (step === null) {
        return refuseCode(session, 'totp', context);
      }
      const { codes, hashes } = newRecoveryCodes();
      await repository.confirmTotpEnrolment(session.adminUserId, {
        secretEncrypted: state.totpPendingSecretEncrypted,
        step,
        now,
        recoveryCodeHashes: hashes,
      });

      await audit.record({
        adminUserId: session.adminUserId,
        action: 'auth.two_factor.enrolled',
        entityType: 'admin_user',
        entityId: session.adminUserId,
        summary:
          session.state === 'ACTIVE' ? 'Moved two-factor to a new device' : 'Set up two-factor',
        context,
      });

      if (session.state === 'ACTIVE') {
        // A new device: sessions elsewhere were opened with the old one.
        await sessions.endAllOf(session.adminUserId, session.sessionId);
        return { recoveryCodes: codes, activated: null };
      }
      const activated = await sessions.activate(session.sessionId);
      await repository.recordLogin(session.adminUserId, now);
      await recordSignIn(session, 'enrolment', context);
      return { recoveryCodes: codes, activated };
    },

    async verify(session, code, context) {
      if (session.state !== 'PENDING_TOTP') {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'This session does not need a code now.',
        );
      }
      const state = await loadState(session);
      if (state.totpSecretEncrypted === null) {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'Two-factor is not set up for this account.',
        );
      }
      if (lockout.isLocked(state.lockedUntil)) {
        wrongCode();
      }
      const now = clock.now();
      const isRecoveryCode = !/^\d{6}$/.test(code);
      let isAccepted: boolean;
      if (isRecoveryCode) {
        isAccepted = await repository.useRecoveryCode(
          session.adminUserId,
          hashRecoveryCode(code),
          now,
        );
      } else {
        const step = matchTotpCode(secretBox.decryptSecret(state.totpSecretEncrypted), code, now);
        isAccepted = step !== null && (await repository.claimTotpStep(session.adminUserId, step));
      }
      const method = isRecoveryCode ? 'recovery-code' : 'totp';
      if (!isAccepted) {
        return refuseCode(session, method, context);
      }
      const activated = await sessions.activate(session.sessionId);
      await repository.recordLogin(session.adminUserId, now);
      await recordSignIn(session, method, context);
      return {
        activated,
        method: isRecoveryCode ? 'RECOVERY_CODE' : 'TOTP',
        recoveryCodesLeft: await repository.countUnusedRecoveryCodes(session.adminUserId),
      };
    },

    async regenerateRecoveryCodes(session, password, context) {
      const state = await loadState(session);
      const check = await verifyPassword(state.passwordHash ?? '', password);
      const isLocked = lockout.isLocked(state.lockedUntil);
      if (!isLocked && !check.valid) {
        await lockout.recordFailure(session.adminUserId, context);
      }
      if (isLocked || !check.valid) {
        throw new UnauthenticatedError('INVALID_CREDENTIALS', 'The password is not right.');
      }
      const { codes, hashes } = newRecoveryCodes();
      await repository.replaceRecoveryCodes(session.adminUserId, hashes);
      await audit.record({
        adminUserId: session.adminUserId,
        action: 'auth.recovery_codes.regenerated',
        entityType: 'admin_user',
        entityId: session.adminUserId,
        summary: 'Replaced the recovery codes',
        context,
      });
      return { recoveryCodes: codes };
    },
  };
}
