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
import type { RecoveryCodes, TotpEnrolment } from '@zappyo/validation';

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
import type { Clock } from '../../common/time/clock.js';
import type { AdminAuthRepository, AdminTotpState } from './admin-auth.repository.js';
import type { AdminSessionService, StartedSession } from './admin-sessions.service.js';
import type { Lockout } from './lockout.js';

const WRONG_CODE_MESSAGE = 'The code is not right.';

export interface ConfirmResult extends RecoveryCodes {
  /** The new full session, when the confirming session was waiting for enrolment. */
  activated: StartedSession | null;
}

export interface TotpService {
  enrol(session: AdminSessionContext): Promise<TotpEnrolment>;
  confirm(session: AdminSessionContext, code: string): Promise<ConfirmResult>;
  verify(session: AdminSessionContext, code: string): Promise<StartedSession>;
  regenerateRecoveryCodes(session: AdminSessionContext, password: string): Promise<RecoveryCodes>;
}

export interface TotpServiceDependencies {
  repository: AdminAuthRepository;
  sessions: AdminSessionService;
  secretBox: SecretBox;
  lockout: Lockout;
  clock: Clock;
}

export function createTotpService({
  repository,
  sessions,
  secretBox,
  lockout,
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

  /** Count a wrong code toward the lockout, then refuse. */
  async function refuseCode(adminUserId: string): Promise<never> {
    await lockout.recordFailure(adminUserId);
    return wrongCode();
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

    async confirm(session, code) {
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
        return refuseCode(session.adminUserId);
      }
      const { codes, hashes } = newRecoveryCodes();
      await repository.confirmTotpEnrolment(session.adminUserId, {
        secretEncrypted: state.totpPendingSecretEncrypted,
        step,
        now,
        recoveryCodeHashes: hashes,
      });

      if (session.state === 'ACTIVE') {
        // A new device: sessions elsewhere were opened with the old one.
        await sessions.endAllOf(session.adminUserId, session.sessionId);
        return { recoveryCodes: codes, activated: null };
      }
      const activated = await sessions.activate(session.sessionId);
      await repository.recordLogin(session.adminUserId, now);
      return { recoveryCodes: codes, activated };
    },

    async verify(session, code) {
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
      if (!isAccepted) {
        return refuseCode(session.adminUserId);
      }
      const activated = await sessions.activate(session.sessionId);
      await repository.recordLogin(session.adminUserId, now);
      return activated;
    },

    async regenerateRecoveryCodes(session, password) {
      const state = await loadState(session);
      const check = await verifyPassword(state.passwordHash ?? '', password);
      const isLocked = lockout.isLocked(state.lockedUntil);
      if (!isLocked && !check.valid) {
        await lockout.recordFailure(session.adminUserId);
      }
      if (isLocked || !check.valid) {
        throw new UnauthenticatedError('INVALID_CREDENTIALS', 'The password is not right.');
      }
      const { codes, hashes } = newRecoveryCodes();
      await repository.replaceRecoveryCodes(session.adminUserId, hashes);
      return { recoveryCodes: codes };
    },
  };
}
