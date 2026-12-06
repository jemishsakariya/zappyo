/**
 * A permanent end of a build (kyp/backend/game-pipeline.md section 14): retrying cannot help, so the job
 * saves the status and error code and stops. `REJECTED` is for unsafe content and is final; `FAILED` is
 * for builds that are broken or need an admin's change before a retry.
 *
 * Anything else a stage throws is a recoverable failure, retried by BullMQ.
 */
import type { BuildErrorCode } from '@zappyo/validation';

export class BuildFailure extends Error {
  constructor(
    readonly status: 'FAILED' | 'REJECTED',
    readonly code: BuildErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BuildFailure';
  }
}

export function rejected(code: BuildErrorCode, message: string): BuildFailure {
  return new BuildFailure('REJECTED', code, message);
}

export function failed(code: BuildErrorCode, message: string): BuildFailure {
  return new BuildFailure('FAILED', code, message);
}
