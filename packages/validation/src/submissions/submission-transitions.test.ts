import { describe, expect, it } from 'vitest';

import { SUBMISSION_STATUSES, type SubmissionStatus } from '../common/statuses.js';
import {
  canMoveSubmission,
  FINAL_SUBMISSION_STATUSES,
  isFinalSubmissionStatus,
  SUBMISSION_TRANSITIONS,
  SUBMISSION_UPLOAD_STATUSES,
} from './submission-transitions.js';

/** Decision 0028 section 1, written out once more so a change to the table is a deliberate one. */
const ALLOWED: ReadonlyArray<[SubmissionStatus, SubmissionStatus]> = [
  ['PENDING_EMAIL_VERIFICATION', 'AWAITING_FILES'],
  ['PENDING_EMAIL_VERIFICATION', 'SCANNING'],
  ['PENDING_EMAIL_VERIFICATION', 'EXPIRED'],
  ['AWAITING_FILES', 'SCANNING'],
  ['AWAITING_FILES', 'EXPIRED'],
  ['SCANNING', 'PENDING_REVIEW'],
  ['SCANNING', 'REJECTED'],
  ['PENDING_REVIEW', 'CHANGES_REQUESTED'],
  ['PENDING_REVIEW', 'APPROVED'],
  ['PENDING_REVIEW', 'REJECTED'],
  ['CHANGES_REQUESTED', 'SCANNING'],
  ['CHANGES_REQUESTED', 'REJECTED'],
  ['CHANGES_REQUESTED', 'EXPIRED'],
  ['APPROVED', 'CONVERTED_TO_DRAFT'],
];

describe('SUBMISSION_STATUSES', () => {
  it('has the nine statuses of decision 0028, including AWAITING_FILES and EXPIRED', () => {
    expect(SUBMISSION_STATUSES).toHaveLength(9);
    expect(SUBMISSION_STATUSES).toContain('AWAITING_FILES');
    expect(SUBMISSION_STATUSES).toContain('EXPIRED');
  });
});

describe('SUBMISSION_TRANSITIONS', () => {
  it('names every status once', () => {
    expect(Object.keys(SUBMISSION_TRANSITIONS).sort()).toEqual([...SUBMISSION_STATUSES].sort());
  });

  it('allows exactly the moves of the decision', () => {
    for (const from of SUBMISSION_STATUSES) {
      for (const to of SUBMISSION_STATUSES) {
        const expected = ALLOWED.some(([a, b]) => a === from && b === to);
        expect(canMoveSubmission(from, to), `${from} → ${to}`).toBe(expected);
      }
    }
  });

  it('refuses the moves that would skip a step or undo a decision', () => {
    expect(canMoveSubmission('PENDING_EMAIL_VERIFICATION', 'PENDING_REVIEW')).toBe(false);
    expect(canMoveSubmission('SCANNING', 'APPROVED')).toBe(false);
    expect(canMoveSubmission('APPROVED', 'REJECTED')).toBe(false);
    expect(canMoveSubmission('REJECTED', 'PENDING_REVIEW')).toBe(false);
    expect(canMoveSubmission('PENDING_REVIEW', 'CONVERTED_TO_DRAFT')).toBe(false);
    expect(canMoveSubmission('PENDING_REVIEW', 'PENDING_REVIEW')).toBe(false);
  });

  it('ends at REJECTED, EXPIRED and CONVERTED_TO_DRAFT only', () => {
    expect(SUBMISSION_STATUSES.filter(isFinalSubmissionStatus)).toEqual(FINAL_SUBMISSION_STATUSES);
  });

  it('lets the developer upload only before scanning and after a change request', () => {
    expect(SUBMISSION_UPLOAD_STATUSES).toEqual([
      'PENDING_EMAIL_VERIFICATION',
      'AWAITING_FILES',
      'CHANGES_REQUESTED',
    ]);
  });
});
