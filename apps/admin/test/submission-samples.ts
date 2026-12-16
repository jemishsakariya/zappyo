import {
  DEFAULT_RUNTIME_CONFIG,
  type AdminSubmission,
  type AdminSubmissionFile,
  type AdminSubmissionListItem,
  type SubmissionFileScanResult,
} from '@zappyo/validation';

/** The preview build id the samples' preview address names (a UUID v7, as the API makes them). */
export const SAMPLE_PREVIEW_BUILD_ID = '01938f6e-7a1c-7000-8000-0000000000b1';
export const SAMPLE_PREVIEW_KEY = 'owlpreview42';

/** The preview address the API gives for the samples, on the test game domain. */
export function samplePreviewUrl(token = 'tok_abcdefghijklmnopqrstuvwxyz'): string {
  return `http://preview-${SAMPLE_PREVIEW_KEY}.games.localhost:8080/${token}/${SAMPLE_PREVIEW_BUILD_ID}/index.html`;
}

/** A submission as the queue shows it (P6-AD-02). */
export function sampleSubmissionListItem(
  overrides: Partial<AdminSubmissionListItem> = {},
): AdminSubmissionListItem {
  return {
    id: 'submission-1',
    gameTitle: 'Owl Run',
    gameType: 'HTML5',
    status: 'PENDING_REVIEW',
    developer: {
      id: 'developer-1',
      name: 'Pixel Forge',
      contactName: 'Ana Pixel',
      email: 'ana@pixelforge.test',
      website: 'https://pixelforge.test',
      isEmailVerified: true,
    },
    scanSummary: 'CLEAN',
    duplicateOfSubmissionId: null,
    createdAt: '2026-12-14T09:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    ...overrides,
  };
}

/** A clean scan of a game ZIP with a ready preview. */
export function cleanZipScan(
  overrides: Partial<SubmissionFileScanResult> = {},
): SubmissionFileScanResult {
  return {
    problem: null,
    checks: {
      malware: { status: 'CLEAN', signature: null, path: null },
      forbiddenFiles: [],
      unknownFileTypes: [],
      findings: [],
      skippedFiles: [],
    },
    detection: { gameType: 'HTML5', confidence: 0.9, evidence: [], entryPointCandidates: [] },
    fileCount: 3,
    totalSizeBytes: 2_048,
    previewRuntimeConfig: null,
    log: [{ stage: 'MALWARE_SCAN', at: '2026-12-14T09:58:00.000Z', message: 'No malware found.' }],
    ...overrides,
  };
}

export function sampleSubmissionFile(
  overrides: Partial<AdminSubmissionFile> = {},
): AdminSubmissionFile {
  return {
    id: 'file-zip',
    role: 'GAME_ZIP',
    fileName: 'owl-run.zip',
    sizeBytes: 2_048,
    checksumSha256: 'a'.repeat(64),
    sortOrder: 0,
    mimeType: null,
    width: null,
    height: null,
    scanStatus: 'CLEAN',
    scanResult: cleanZipScan(),
    hasImagePreview: false,
    previewStatus: 'READY',
    previewEntryPoint: 'index.html',
    previewEngine: 'HTML5',
    previewRuntimeConfig: { ...DEFAULT_RUNTIME_CONFIG, updatedAt: null },
    filesDeletedAt: null,
    createdAt: '2026-12-14T09:10:00.000Z',
    ...overrides,
  };
}

/** An image file (icon or screenshot) that passed its check. */
export function sampleImageFile(overrides: Partial<AdminSubmissionFile> = {}): AdminSubmissionFile {
  return sampleSubmissionFile({
    id: 'file-icon',
    role: 'ICON',
    fileName: 'icon.png',
    sizeBytes: 512,
    mimeType: 'image/png',
    width: 512,
    height: 512,
    scanResult: cleanZipScan({
      checks: null,
      detection: null,
      fileCount: null,
      totalSizeBytes: null,
    }),
    hasImagePreview: true,
    previewStatus: 'NONE',
    previewEntryPoint: null,
    previewEngine: null,
    previewRuntimeConfig: null,
    ...overrides,
  });
}

/** A submission waiting for review, with a ZIP, an icon and a screenshot, a note and its history. */
export function sampleSubmission(overrides: Partial<AdminSubmission> = {}): AdminSubmission {
  return {
    ...sampleSubmissionListItem(),
    description: 'A small runner game about an owl.\nCollect the stars.',
    proposedCategories: ['Arcade', 'Runner'],
    externalUrl: null,
    supportedDevices: ['DESKTOP', 'PHONE'],
    controls: 'Arrow keys to run, space to jump.',
    licenseInfo: 'All art is our own.',
    thirdPartySdkDetails: '',
    additionalNotes: '',
    hasDistributionRights: true,
    acceptedTermsAt: '2026-12-14T09:00:00.000Z',
    acceptedTermsVersion: 'developer-terms@r2',
    emailVerifiedAt: '2026-12-14T09:05:00.000Z',
    filesFinishedAt: '2026-12-14T09:20:00.000Z',
    expiresAt: null,
    rejectionReason: null,
    convertedGameId: null,
    isPreviewAvailable: true,
    files: [
      sampleSubmissionFile(),
      sampleImageFile(),
      sampleImageFile({ id: 'file-shot', role: 'SCREENSHOT', fileName: 'shot.png', sortOrder: 0 }),
    ],
    reviews: [
      {
        id: 'review-1',
        kind: 'NOTE',
        message: 'Plays well on a laptop.',
        isInternal: true,
        admin: { id: 'admin-1', displayName: 'Rita Reviewer' },
        createdAt: '2026-12-14T11:00:00.000Z',
      },
    ],
    history: [
      {
        id: 'history-1',
        fromStatus: null,
        toStatus: 'PENDING_EMAIL_VERIFICATION',
        reason: '',
        emailKind: 'submission-verify-email',
        changedBy: null,
        createdAt: '2026-12-14T09:00:00.000Z',
      },
      {
        id: 'history-2',
        fromStatus: 'PENDING_EMAIL_VERIFICATION',
        toStatus: 'SCANNING',
        reason: '',
        emailKind: 'submission-received',
        changedBy: null,
        createdAt: '2026-12-14T09:20:00.000Z',
      },
      {
        id: 'history-3',
        fromStatus: 'SCANNING',
        toStatus: 'PENDING_REVIEW',
        reason: '',
        emailKind: null,
        changedBy: null,
        createdAt: '2026-12-14T10:00:00.000Z',
      },
    ],
    ...overrides,
  };
}
