/**
 * The pure submission rules (P6-BE-03 to BE-09). The status transition table itself is tested in
 * `packages/validation/src/submissions/submission-transitions.test.ts`.
 */
import { SUBMISSION_STATUSES, type SubmissionScanStatus } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { attachmentDisposition } from './submission-review.service.js';
import {
  hashSubmissionToken,
  SUBMISSION_TOKEN_LIFETIMES_MS,
  submissionReviewUrl,
  submissionStatusUrl,
  verifyEmailUrl,
} from './submission-tokens.js';
import {
  allowsPreview,
  megabytes,
  missingFileRoles,
  replacesEarlierFile,
  scanSummaryOf,
} from './submissions.rules.js';
import { termsVersionOf } from './submissions.service.js';

describe('missingFileRoles', () => {
  it('needs a game ZIP and an icon, but no ZIP for a game on the developer’s own address', () => {
    expect(missingFileRoles('HTML5', [])).toEqual(['GAME_ZIP', 'ICON']);
    expect(missingFileRoles('UNITY_WEBGL', ['SCREENSHOT', 'ICON'])).toEqual(['GAME_ZIP']);
    expect(missingFileRoles('HTML5', ['GAME_ZIP', 'ICON'])).toEqual([]);
    expect(missingFileRoles('EXTERNAL_IFRAME', [])).toEqual(['ICON']);
    expect(missingFileRoles('EXTERNAL_IFRAME', ['ICON'])).toEqual([]);
  });
});

describe('replacesEarlierFile', () => {
  it('replaces a ZIP or an icon; screenshots add up', () => {
    expect(replacesEarlierFile('GAME_ZIP')).toBe(true);
    expect(replacesEarlierFile('ICON')).toBe(true);
    expect(replacesEarlierFile('SCREENSHOT')).toBe(false);
  });
});

describe('scanSummaryOf', () => {
  it.each<[SubmissionScanStatus[], string]>([
    [[], 'NO_FILES'],
    [['CLEAN', 'CLEAN'], 'CLEAN'],
    [['CLEAN', 'PENDING'], 'PENDING'],
    [['SCANNING', 'CLEAN'], 'PENDING'],
    [['PENDING', 'FAILED'], 'FAILED'],
    [['FAILED', 'UNSAFE', 'CLEAN'], 'UNSAFE'],
  ])('%j gives %s, the worst result first', (statuses, summary) => {
    expect(scanSummaryOf(statuses)).toBe(summary);
  });
});

describe('allowsPreview', () => {
  it('allows a preview in every status but rejected, expired and converted', () => {
    const closed = SUBMISSION_STATUSES.filter((status) => !allowsPreview(status));
    expect(closed.sort()).toEqual(['CONVERTED_TO_DRAFT', 'EXPIRED', 'REJECTED']);
  });
});

describe('small helpers', () => {
  it('counts megabytes in MiB', () => {
    expect(megabytes(2)).toBe(2 * 1024 * 1024);
  });

  it('names the terms version after the revision', () => {
    expect(termsVersionOf(7)).toBe('developer-terms@r7');
  });

  it('keeps tokens out of storage and puts them only in the link query', () => {
    const token = 'abc_DEF-123';
    expect(hashSubmissionToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSubmissionToken(token)).not.toContain(token);
    expect(verifyEmailUrl('https://zappyo.test', token)).toBe(
      'https://zappyo.test/submit-game/verify?token=abc_DEF-123',
    );
    expect(submissionStatusUrl('https://zappyo.test', token)).toBe(
      'https://zappyo.test/submit-game/status?token=abc_DEF-123',
    );
    expect(submissionReviewUrl('https://admin.zappyo.test', 'id-1')).toBe(
      'https://admin.zappyo.test/submissions/id-1',
    );
  });

  it('gives upload and verify tokens a day, and the status link six months', () => {
    expect(SUBMISSION_TOKEN_LIFETIMES_MS.UPLOAD).toBe(86_400_000);
    expect(SUBMISSION_TOKEN_LIFETIMES_MS.EMAIL_VERIFY).toBe(86_400_000);
    expect(SUBMISSION_TOKEN_LIFETIMES_MS.STATUS).toBe(180 * 86_400_000);
  });

  it('downloads under the file’s own name, with no header injection', () => {
    expect(attachmentDisposition('owl.zip')).toBe(
      'attachment; filename="owl.zip"; filename*=UTF-8\'\'owl.zip',
    );
    const odd = attachmentDisposition('ünï "x"\r\n.zip');
    expect(odd).not.toMatch(/[\r\n]/u);
    expect(odd).toContain('filename="_n_ _x___.zip"');
    expect(odd).toContain("filename*=UTF-8''%C3%BCn%C3%AF%20%22x%22%0D%0A.zip");
  });
});
