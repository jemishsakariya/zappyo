import type { ActivateBuildResult, AdminBuildSummary, BuildStatus } from '@zappyo/validation';

import type { ConfirmSpec } from '@/components/data-table';

/*
 * Making a build live, rolling back and deleting builds (kyp/adminpanel/game-management-flow.md Steps 9,
 * 10 and 11): when each is offered, how the confirm dialog words it, and what the admin is told after.
 */

/** The live build as the screen shows it: the game's `activeBuild`. */
export type ShownActiveBuild = { id: string; versionNumber: number } | null;

/** The statuses the API refuses to delete: the build is waiting or being processed (cancel it first). */
const ON_ITS_WAY: ReadonlySet<BuildStatus> = new Set(['QUEUED', 'SCANNING', 'PROCESSING']);

function versionText(versionNumber: number): string {
  return `version ${String(versionNumber)}`;
}

/** Only a ready build whose files are kept can go live, and the live one is live already. */
export function canBeActivated(
  build: Pick<AdminBuildSummary, 'status' | 'filesDeletedAt' | 'isActive'>,
): boolean {
  return build.status === 'READY' && build.filesDeletedAt === null && !build.isActive;
}

/**
 * Any build but the live one and one on its way. A build whose files were already deleted keeps Delete: the
 * removal may not have been queued (the API's `503`), and deleting again queues it.
 */
export function canBeDeleted(build: Pick<AdminBuildSummary, 'status' | 'isActive'>): boolean {
  return !build.isActive && !ON_ITS_WAY.has(build.status);
}

/** Older than the live version: activating it is a rollback. */
export function isRollback(
  build: Pick<AdminBuildSummary, 'versionNumber'>,
  active: ShownActiveBuild,
): boolean {
  return active !== null && build.versionNumber < active.versionNumber;
}

export function activateConfirm(
  gameTitle: string,
  build: Pick<AdminBuildSummary, 'versionNumber'>,
  active: ShownActiveBuild,
): ConfirmSpec {
  const version = versionText(build.versionNumber);
  if (isRollback(build, active)) {
    return {
      title: `Roll back '${gameTitle}' to ${version}?`,
      description: `${capitalised(version)} becomes the live version again. The newer versions stay in the history.`,
      confirmLabel: 'Roll back',
      tone: 'default',
    };
  }
  return {
    title: `Make ${version} the live version of '${gameTitle}'?`,
    description:
      'Players will get it on their next load. The current version stays in the history.',
    confirmLabel: 'Make live',
    tone: 'default',
  };
}

export function deleteConfirm(
  build: Pick<AdminBuildSummary, 'versionNumber' | 'filesDeletedAt'>,
): ConfirmSpec {
  const version = versionText(build.versionNumber);
  if (build.filesDeletedAt !== null) {
    return {
      title: `Remove the files of ${version} again?`,
      description:
        'Its files are marked deleted, but their removal may not have started. This starts it again.',
      confirmLabel: 'Remove files',
      tone: 'danger',
    };
  }
  return {
    title: `Delete the files of ${version}?`,
    description:
      'Its files are removed from storage and it can no longer be previewed or made live. The version stays in the history. This cannot be undone.',
    confirmLabel: 'Delete files',
    tone: 'danger',
  };
}

function capitalised(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/**
 * The toast after an activation. Two activations at once both succeed, one after the other: when the build
 * replaced is not the one the screen showed as live, another admin made a version live in the meantime,
 * and the admin is told which (its version when this page of the history has it).
 */
export function activatedMessage(
  build: Pick<AdminBuildSummary, 'id' | 'versionNumber'>,
  result: ActivateBuildResult,
  shown: ShownActiveBuild,
  versionOf: (buildId: string) => number | null,
): string {
  const live = `${capitalised(versionText(build.versionNumber))} is now live.`;
  const replaced = result.previousBuildId;
  if (replaced === null || replaced === build.id || replaced === (shown?.id ?? null)) {
    return live;
  }
  const replacedVersion = versionOf(replaced);
  const which = replacedVersion === null ? 'another version' : versionText(replacedVersion);
  return `${live} It replaced ${which}, which another admin had made live in the meantime.`;
}
