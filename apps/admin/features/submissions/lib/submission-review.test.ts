import type { SubmissionStatus } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  sampleImageFile,
  sampleSubmission,
  sampleSubmissionFile,
  cleanZipScan,
} from '@/test/submission-samples';

import {
  conversionCopiesOf,
  emailsSentOf,
  imageAltOf,
  imagesOf,
  isDownloadable,
  previewProblemOf,
  reviewActionsFor,
  submissionNotesOf,
  submissionTimelineOf,
} from './submission-review';

const REVIEWER = { canReview: true, canCreateGames: true };

describe('submission review rules', () => {
  it('offers only the moves the transition table allows from each status', () => {
    const offers = (status: SubmissionStatus): unknown => reviewActionsFor(status, REVIEWER);
    expect(offers('PENDING_REVIEW')).toEqual({
      decisions: ['REQUEST_CHANGES', 'APPROVE', 'REJECT'],
      canConvert: false,
    });
    expect(offers('CHANGES_REQUESTED')).toEqual({ decisions: ['REJECT'], canConvert: false });
    expect(offers('APPROVED')).toEqual({ decisions: [], canConvert: true });
    // A reviewer may refuse a submission while its files are still being scanned, as the API allows.
    expect(offers('SCANNING')).toEqual({ decisions: ['REJECT'], canConvert: false });
    for (const status of ['AWAITING_FILES', 'REJECTED', 'EXPIRED', 'CONVERTED_TO_DRAFT'] as const) {
      expect(offers(status)).toEqual({ decisions: [], canConvert: false });
    }
  });

  it('offers nothing without the review permission, and no conversion without games.create', () => {
    expect(reviewActionsFor('PENDING_REVIEW', { canReview: false, canCreateGames: true })).toEqual({
      decisions: [],
      canConvert: false,
    });
    expect(reviewActionsFor('APPROVED', { canReview: true, canCreateGames: false })).toEqual({
      decisions: [],
      canConvert: false,
    });
  });

  it('keeps only notes in the thread, and names who moved the submission', () => {
    const submission = sampleSubmission({
      reviews: [
        ...sampleSubmission().reviews,
        {
          id: 'review-2',
          kind: 'REQUEST_CHANGES',
          message: 'Please add sound.',
          isInternal: false,
          admin: { id: 'admin-1', displayName: 'Rita Reviewer' },
          createdAt: '2026-12-14T12:00:00.000Z',
        },
      ],
      history: [
        ...sampleSubmission().history,
        {
          id: 'history-4',
          fromStatus: 'PENDING_REVIEW',
          toStatus: 'CHANGES_REQUESTED',
          reason: 'Please add sound.',
          emailKind: 'submission-changes-requested',
          changedBy: { id: 'admin-1', displayName: 'Rita Reviewer' },
          createdAt: '2026-12-14T12:00:00.000Z',
        },
      ],
    });
    expect(submissionNotesOf(submission).map((note) => note.message)).toEqual([
      'Plays well on a laptop.',
    ]);
    expect(submissionTimelineOf(submission).map((entry) => entry.actorName)).toEqual([
      'The developer',
      'The developer',
      null,
      'Rita Reviewer',
    ]);
    expect(submissionTimelineOf(submission).at(-1)?.reason).toBe('Please add sound.');
    expect(submissionTimelineOf(submission)[0]?.reason).toBeNull();
    expect(emailsSentOf(submission).map((email) => email.label)).toEqual([
      'Confirm your email',
      'Submission received',
      'Changes requested',
    ]);
  });

  it('explains why there is no preview, and has no problem when there is one', () => {
    expect(previewProblemOf(sampleSubmission())).toBeNull();
    const unsafe = sampleSubmission({
      isPreviewAvailable: false,
      files: [
        sampleSubmissionFile({
          scanStatus: 'UNSAFE',
          previewStatus: 'NONE',
          scanResult: cleanZipScan({
            problem: { code: 'MALWARE_DETECTED', message: 'Malware was found in game.exe.' },
          }),
        }),
      ],
    });
    expect(previewProblemOf(unsafe)).toBe(
      'No preview: the scan refused the game. Malware was found in game.exe.',
    );
    expect(
      previewProblemOf(
        sampleSubmission({ isPreviewAvailable: false, gameType: 'EXTERNAL_IFRAME' }),
      ),
    ).toContain('developer’s own address');
    expect(
      previewProblemOf(
        sampleSubmission({ isPreviewAvailable: false, status: 'CONVERTED_TO_DRAFT' }),
      ),
    ).toContain('now a draft game');
    expect(
      previewProblemOf(sampleSubmission({ isPreviewAvailable: false, status: 'REJECTED' })),
    ).toBe('A rejected or expired submission is not previewed any more.');
    expect(previewProblemOf(sampleSubmission({ isPreviewAvailable: false, files: [] }))).toBe(
      'No game ZIP was uploaded, so there is nothing to preview.',
    );
    expect(
      previewProblemOf(
        sampleSubmission({
          isPreviewAvailable: false,
          files: [sampleSubmissionFile({ scanStatus: 'SCANNING', previewStatus: 'NONE' })],
        }),
      ),
    ).toBe('The preview is made once the scan has finished.');
  });

  it('lists the icon before the screenshots, and only checked images', () => {
    const submission = sampleSubmission({
      files: [
        sampleImageFile({ id: 'shot-2', role: 'SCREENSHOT', sortOrder: 1 }),
        sampleImageFile({ id: 'shot-1', role: 'SCREENSHOT', sortOrder: 0 }),
        sampleImageFile({
          id: 'shot-bad',
          role: 'SCREENSHOT',
          sortOrder: 2,
          hasImagePreview: false,
        }),
        sampleImageFile({ id: 'icon' }),
        sampleSubmissionFile(),
      ],
    });
    expect(imagesOf(submission).map((file) => file.id)).toEqual(['icon', 'shot-1', 'shot-2']);
    expect(imageAltOf({ role: 'SCREENSHOT', sortOrder: 1 })).toBe('Submitted screenshot 2');
    expect(imageAltOf({ role: 'ICON', sortOrder: 0 })).toBe('Submitted icon');
  });

  it('lets only clean, still-stored files be downloaded', () => {
    expect(isDownloadable({ scanStatus: 'CLEAN', filesDeletedAt: null })).toBe(true);
    expect(isDownloadable({ scanStatus: 'UNSAFE', filesDeletedAt: null })).toBe(false);
    expect(isDownloadable({ scanStatus: 'PENDING', filesDeletedAt: null })).toBe(false);
    expect(
      isDownloadable({ scanStatus: 'CLEAN', filesDeletedAt: '2026-12-15T10:00:00.000Z' }),
    ).toBe(false);
  });

  it('says what converting copies, with ads on only when no SDK was declared', () => {
    expect(conversionCopiesOf(sampleSubmission())).toEqual([
      'The title, a short description, the developer, the devices and the licence details.',
      'The game ZIP, as the game’s first version. It is checked again before it can be played.',
      'The icon and screenshots (2 images), into the media library.',
      'Ads on, as the developer declared no ads or SDKs of their own.',
    ]);
    expect(
      conversionCopiesOf(
        sampleSubmission({
          gameType: 'EXTERNAL_IFRAME',
          files: [],
          thirdPartySdkDetails: 'AdSense',
        }),
      ),
    ).toEqual([
      'The title, a short description, the developer, the devices and the licence details.',
      'The game’s address, as an external game.',
      'Ads off, as the developer declared ads or SDKs of their own.',
    ]);
  });
});
