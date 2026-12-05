/**
 * Account lockout against password and two-factor guessing (kyp/backend/auth-and-permissions.md section 8).
 *
 * Every wrong password or two-factor code counts. After `maxFailures` the account is locked; each new lock
 * lasts twice as long as the one before, up to `maxLockMs`. A full sign-in clears the count and the lock
 * history. The count and the lock are saved on the account, so a Redis flush or restart unlocks nobody.
 * (The per-IP limit is the `admin-login` rate-limit bucket.)
 */
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminAuthRepository } from './admin-auth.repository.js';

export interface LockoutPolicy {
  /** Wrong attempts that lock the account. */
  maxFailures: number;
  /** Length of the first lock. */
  firstLockMs: number;
  /** The longest a lock can last, however often it repeats. */
  maxLockMs: number;
}

const MINUTE_MS = 60_000;

export const DEFAULT_LOCKOUT_POLICY: LockoutPolicy = {
  maxFailures: 5,
  firstLockMs: 15 * MINUTE_MS,
  maxLockMs: 24 * 60 * MINUTE_MS,
};

/** How long the next lock lasts when the account was already locked `previousLocks` times. */
export function lockDurationMs(policy: LockoutPolicy, previousLocks: number): number {
  return Math.min(policy.firstLockMs * 2 ** previousLocks, policy.maxLockMs);
}

export interface Lockout {
  isLocked(lockedUntil: Date | null): boolean;
  /** Count one wrong password or code; locks the account when the limit is reached. */
  recordFailure(adminUserId: string, context: RequestContext): Promise<void>;
}

export interface LockoutDependencies {
  repository: AdminAuthRepository;
  policy: LockoutPolicy;
  clock: Clock;
  logger: Logger;
  audit: AuditLog;
}

export function createLockout({
  repository,
  policy,
  clock,
  logger,
  audit,
}: LockoutDependencies): Lockout {
  return {
    isLocked(lockedUntil) {
      return lockedUntil !== null && lockedUntil.getTime() > clock.now().getTime();
    },

    async recordFailure(adminUserId, context) {
      const now = clock.now();
      const counted = await repository.addFailedAttempt(adminUserId, now);
      if (counted === null || counted.failedLoginCount < policy.maxFailures) {
        return;
      }
      const lockedUntil = new Date(now.getTime() + lockDurationMs(policy, counted.lockCount));
      const isLocked = await repository.lockAccount(adminUserId, {
        maxFailures: policy.maxFailures,
        lockedUntil,
      });
      if (isLocked) {
        logger.warn(
          { adminUserId, lockedUntil: lockedUntil.toISOString(), lockCount: counted.lockCount + 1 },
          'admin account locked after too many wrong attempts',
        );
        await audit.record({
          adminUserId,
          action: 'auth.account.locked',
          entityType: 'admin_user',
          entityId: adminUserId,
          summary: 'Account locked after too many wrong passwords or codes',
          details: { lockedUntil, lockCount: counted.lockCount + 1 },
          context,
        });
      }
    },
  };
}
