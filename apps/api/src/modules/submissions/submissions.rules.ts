/**
 * Pure submission rules, tested without a database: the files a submission needs before it can be
 * scanned, the per-role file limits, the scan summary of the review queue, and size units.
 */
import type {
  GameType,
  SubmissionFileRole,
  SubmissionScanStatus,
  SubmissionScanSummary,
  SubmissionStatus,
} from '@zappyo/validation';

const MIB = 1024 * 1024;

export function megabytes(value: number): number {
  return value * MIB;
}

/**
 * The required roles that have no file yet: always an icon, and a game ZIP unless the game runs from
 * the developer's own address (`EXTERNAL_IFRAME`). Screenshots are optional.
 */
export function missingFileRoles(
  gameType: GameType,
  roles: readonly SubmissionFileRole[],
): SubmissionFileRole[] {
  const required: SubmissionFileRole[] =
    gameType === 'EXTERNAL_IFRAME' ? ['ICON'] : ['GAME_ZIP', 'ICON'];
  return required.filter((role) => !roles.includes(role));
}

/** A game ZIP and an icon replace the earlier file of their role; screenshots add up to the limit. */
export function replacesEarlierFile(role: SubmissionFileRole): boolean {
  return role !== 'SCREENSHOT';
}

/** The worst scan result of a submission's files, for the review queue. */
export function scanSummaryOf(statuses: readonly SubmissionScanStatus[]): SubmissionScanSummary {
  if (statuses.length === 0) {
    return 'NO_FILES';
  }
  if (statuses.includes('UNSAFE')) {
    return 'UNSAFE';
  }
  if (statuses.includes('FAILED')) {
    return 'FAILED';
  }
  if (statuses.includes('PENDING') || statuses.includes('SCANNING')) {
    return 'PENDING';
  }
  return 'CLEAN';
}

/** A rejected, expired or converted submission has no preview (decision 0028 section 5). */
export function allowsPreview(status: SubmissionStatus): boolean {
  return status !== 'REJECTED' && status !== 'EXPIRED' && status !== 'CONVERTED_TO_DRAFT';
}
