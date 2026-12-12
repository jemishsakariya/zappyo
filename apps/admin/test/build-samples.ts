import type { AdminBuild } from '@zappyo/validation';

import { sampleAdminGame } from './game-samples';

/** The game the sample builds belong to (Car Racing). */
export const BUILD_GAME_ID = sampleAdminGame().id;

/** A build as the API answers it: version 1, ready, with a little of everything. */
export function sampleAdminBuild(overrides: Partial<AdminBuild> = {}): AdminBuild {
  return {
    id: '01900000-0000-7000-8000-0000000000d1',
    gameId: BUILD_GAME_ID,
    versionNumber: 1,
    status: 'READY',
    processingStage: null,
    progressPercent: 100,
    isActive: false,
    entryPoint: 'index.html',
    detectedGameType: 'PHASER',
    gameTypeOverride: null,
    fileCount: 12,
    totalSizeBytes: 2_621_440,
    errorCode: null,
    errorMessage: null,
    versionNote: '',
    uploadedBy: { id: '01900000-0000-7000-8000-0000000000e1', displayName: 'Asha Admin' },
    processedAt: '2026-12-10T10:05:00.000Z',
    activatedAt: null,
    filesDeletedAt: null,
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:05:00.000Z',
    isCancelRequested: false,
    detectionDetails: {
      gameType: 'PHASER',
      confidence: 0.9,
      evidence: ['phaser.min.js found'],
      entryPointCandidates: ['index.html'],
    },
    scanResult: {
      malware: { status: 'CLEAN', signature: null, path: null },
      forbiddenFiles: [],
      unknownFileTypes: [],
      findings: [],
      skippedFiles: [],
    },
    processingLog: [
      { stage: 'DOWNLOAD', at: '2026-12-10T10:01:00.000Z', message: 'Upload fetched.' },
      { stage: null, at: '2026-12-10T10:05:00.000Z', message: 'Build ready.' },
    ],
    ...overrides,
  };
}
