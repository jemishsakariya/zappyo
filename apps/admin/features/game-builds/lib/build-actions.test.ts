import { describe, expect, it } from 'vitest';

import { sampleAdminBuild } from '@/test/build-samples';

import {
  activateConfirm,
  activatedMessage,
  canBeActivated,
  canBeDeleted,
  deleteConfirm,
  isRollback,
} from './build-actions';

const READY = sampleAdminBuild({ versionNumber: 3 });
const LIVE = { id: 'live-build', versionNumber: 3 };
const RESULT = { gameId: READY.gameId, activeBuildId: READY.id, previousBuildId: LIVE.id };

describe('canBeActivated', () => {
  it('is true only for a ready build with its files that is not live', () => {
    expect(canBeActivated(READY)).toBe(true);
    expect(canBeActivated({ ...READY, isActive: true })).toBe(false);
    expect(canBeActivated({ ...READY, filesDeletedAt: '2026-12-11T09:00:00.000Z' })).toBe(false);
    for (const status of [
      'UPLOADING',
      'QUEUED',
      'SCANNING',
      'PROCESSING',
      'FAILED',
      'REJECTED',
    ] as const) {
      expect(canBeActivated({ ...READY, status })).toBe(false);
    }
  });
});

describe('canBeDeleted', () => {
  it('is true for any build but the live one and one on its way', () => {
    for (const status of ['UPLOADING', 'READY', 'FAILED', 'REJECTED'] as const) {
      expect(canBeDeleted({ status, isActive: false })).toBe(true);
    }
    for (const status of ['QUEUED', 'SCANNING', 'PROCESSING'] as const) {
      expect(canBeDeleted({ status, isActive: false })).toBe(false);
    }
    expect(canBeDeleted({ status: 'READY', isActive: true })).toBe(false);
  });
});

describe('isRollback', () => {
  it('is true only for a version older than the live one', () => {
    expect(isRollback({ versionNumber: 2 }, LIVE)).toBe(true);
    expect(isRollback({ versionNumber: 4 }, LIVE)).toBe(false);
    expect(isRollback({ versionNumber: 3 }, LIVE)).toBe(false);
    expect(isRollback({ versionNumber: 1 }, null)).toBe(false);
  });
});

describe('activateConfirm', () => {
  it('words a newer version, or the first one, as making it live', () => {
    const expected = {
      title: "Make version 4 the live version of 'Car Racing'?",
      description:
        'Players will get it on their next load. The current version stays in the history.',
      confirmLabel: 'Make live',
      tone: 'default',
    };
    expect(activateConfirm('Car Racing', { versionNumber: 4 }, LIVE)).toEqual(expected);
    expect(activateConfirm('Car Racing', { versionNumber: 4 }, null)).toEqual(expected);
  });

  it('words an older version as a rollback', () => {
    expect(activateConfirm('Car Racing', { versionNumber: 2 }, LIVE)).toEqual({
      title: "Roll back 'Car Racing' to version 2?",
      description:
        'Version 2 becomes the live version again. The newer versions stay in the history.',
      confirmLabel: 'Roll back',
      tone: 'default',
    });
  });
});

describe('deleteConfirm', () => {
  it('says the files go and the version stays', () => {
    expect(deleteConfirm({ versionNumber: 2, filesDeletedAt: null })).toEqual({
      title: 'Delete the files of version 2?',
      description:
        'Its files are removed from storage and it can no longer be previewed or made live. The version stays in the history. This cannot be undone.',
      confirmLabel: 'Delete files',
      tone: 'danger',
    });
  });

  it('offers to start the removal again for files already marked deleted', () => {
    expect(
      deleteConfirm({ versionNumber: 2, filesDeletedAt: '2026-12-11T09:00:00.000Z' }),
    ).toMatchObject({
      title: 'Remove the files of version 2 again?',
      confirmLabel: 'Remove files',
    });
  });
});

describe('activatedMessage', () => {
  const versionOf = (buildId: string): number | null => (buildId === 'other-build' ? 5 : null);

  it('says the version is live when it replaced the one the screen showed, or none', () => {
    expect(activatedMessage(READY, RESULT, LIVE, versionOf)).toBe('Version 3 is now live.');
    expect(activatedMessage(READY, { ...RESULT, previousBuildId: null }, null, versionOf)).toBe(
      'Version 3 is now live.',
    );
    // Already live (another admin made this very build live): nothing else changed.
    expect(activatedMessage(READY, { ...RESULT, previousBuildId: READY.id }, LIVE, versionOf)).toBe(
      'Version 3 is now live.',
    );
  });

  it('names the version another admin had made live in the meantime', () => {
    expect(
      activatedMessage(READY, { ...RESULT, previousBuildId: 'other-build' }, LIVE, versionOf),
    ).toBe(
      'Version 3 is now live. It replaced version 5, which another admin had made live in the meantime.',
    );
    expect(
      activatedMessage(READY, { ...RESULT, previousBuildId: 'unknown-build' }, null, versionOf),
    ).toBe(
      'Version 3 is now live. It replaced another version, which another admin had made live in the meantime.',
    );
  });
});
