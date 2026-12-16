import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PublicSubmissionStatus } from '@zappyo/validation';

import { ApiConflictError, ApiNotFoundError } from '@/services/api-errors';
import {
  finishSubmissionUploads,
  getNewUploadToken,
  getSubmissionStatus,
} from '@/services/submissions.service';

import type { FileLimits } from '../lib/file-checks';
import { SubmissionStatusView } from './submission-status-view';

vi.mock('@/services/submissions.service', () => ({
  getSubmissionStatus: vi.fn(),
  getNewUploadToken: vi.fn(),
  finishSubmissionUploads: vi.fn(),
  abortSubmissionUpload: vi.fn(),
  removeSubmissionFile: vi.fn(),
}));

const TOKEN = 's'.repeat(43);
const UPLOAD_TOKEN = 'u'.repeat(43);
const SUBMISSION_ID = '0195f2a0-0000-7000-8000-000000000001';
const LIMITS: FileLimits = {
  maxZipBytes: 500 * 1024 * 1024,
  maxImageBytes: 5 * 1024 * 1024,
  maxScreenshots: 8,
  imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
};

const PENDING_REVIEW: PublicSubmissionStatus = {
  submissionId: SUBMISSION_ID,
  gameTitle: 'Rocket Run',
  gameType: 'PHASER',
  status: 'PENDING_REVIEW',
  submittedAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
  changeRequestMessage: null,
  rejectionReason: null,
  canUpload: false,
  files: [
    { id: 'f1', role: 'GAME_ZIP', fileName: 'rocket.zip', sizeBytes: 3 * 1024 * 1024 },
    { id: 'f2', role: 'ICON', fileName: 'icon.png', sizeBytes: 20 * 1024 },
  ],
  history: [
    { status: 'PENDING_EMAIL_VERIFICATION', at: '2026-12-01T10:00:00.000Z' },
    { status: 'SCANNING', at: '2026-12-01T11:00:00.000Z' },
    { status: 'PENDING_REVIEW', at: '2026-12-02T10:00:00.000Z' },
  ],
};

const CHANGES_REQUESTED: PublicSubmissionStatus = {
  ...PENDING_REVIEW,
  status: 'CHANGES_REQUESTED',
  canUpload: true,
  changeRequestMessage: 'Please add a pause button.\n<b>Thanks</b>',
};

function errorFields(status: number, code: 'NOT_FOUND' | 'INVALID_STATE_TRANSITION') {
  return {
    status,
    code,
    message: 'API text',
    requestId: null,
    details: null,
    retryAfterSeconds: null,
  };
}

function renderView() {
  return render(<SubmissionStatusView limits={LIMITS} />);
}

beforeEach(() => {
  window.history.replaceState(null, '', `/submit-game/status?token=${TOKEN}`);
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('SubmissionStatusView', () => {
  it('shows the status, dates, files and history, with the token out of the address', async () => {
    vi.mocked(getSubmissionStatus).mockResolvedValue(PENDING_REVIEW);
    renderView();
    expect(await screen.findByRole('heading', { name: 'In the review queue' })).toBeTruthy();
    expect(screen.getByText('Rocket Run')).toBeTruthy();
    expect(
      screen.getByText('Our team will play your game and get back to you by email.'),
    ).toBeTruthy();
    const dates = screen.getByText('Sent').parentElement;
    expect(dates?.textContent).toBe('SentDec 1, 2026Last changeDec 2, 2026');
    expect(screen.getByText('Game ZIP file: rocket.zip (3 MB)')).toBeTruthy();
    const history = screen.getByRole('heading', { name: 'History' }).parentElement;
    expect(within(history ?? document.body).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('heading', { name: 'Send new files' })).toBeNull();
    expect(getSubmissionStatus).toHaveBeenCalledWith(TOKEN);
    expect(window.location.search).toBe('');
    expect(document.body.innerHTML).not.toContain(TOKEN);
  });

  it('says the link is not valid when the API does not know the token', async () => {
    vi.mocked(getSubmissionStatus).mockRejectedValue(
      new ApiNotFoundError(errorFields(404, 'NOT_FOUND')),
    );
    renderView();
    expect(await screen.findByRole('heading', { name: 'This link is not valid' })).toBeTruthy();
  });

  it('shows the team’s request as plain text and offers new files with a fresh upload token', async () => {
    const user = userEvent.setup();
    vi.mocked(getSubmissionStatus)
      .mockResolvedValueOnce(CHANGES_REQUESTED)
      .mockResolvedValueOnce({ ...PENDING_REVIEW, status: 'SCANNING' });
    vi.mocked(getNewUploadToken).mockResolvedValue({
      submissionId: SUBMISSION_ID,
      uploadToken: UPLOAD_TOKEN,
      expiresAt: '2026-12-17T10:00:00.000Z',
    });
    vi.mocked(finishSubmissionUploads).mockResolvedValue({
      submissionId: SUBMISSION_ID,
      status: 'SCANNING',
    });
    renderView();

    expect(await screen.findByRole('heading', { name: 'Changes requested' })).toBeTruthy();
    const request = screen.getByText(/Please add a pause button\./);
    expect(request.textContent).toBe('Please add a pause button.\n<b>Thanks</b>');
    expect(request.querySelector('b')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Game ZIP file' })).toBeTruthy();
    expect(getNewUploadToken).toHaveBeenCalledWith(TOKEN);
    // The files it has are listed in the upload areas, ready to keep or replace.
    expect(screen.getByRole('button', { name: 'Remove rocket.zip' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    expect(finishSubmissionUploads).toHaveBeenCalledWith({
      submissionId: SUBMISSION_ID,
      uploadToken: UPLOAD_TOKEN,
    });
    expect(await screen.findByRole('heading', { name: 'Checking your files' })).toBeTruthy();
    expect(vi.mocked(getSubmissionStatus).mock.calls).toEqual([[TOKEN], [TOKEN]]);
  });

  it('says so when the submission stopped taking files meanwhile', async () => {
    vi.mocked(getSubmissionStatus).mockResolvedValue(CHANGES_REQUESTED);
    vi.mocked(getNewUploadToken).mockRejectedValue(
      new ApiConflictError(errorFields(409, 'INVALID_STATE_TRANSITION')),
    );
    renderView();
    expect(
      await screen.findByText('This submission no longer takes files. Its status has changed.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check the status again' })).toBeTruthy();
  });

  it('shows the reason of a game we cannot publish', async () => {
    vi.mocked(getSubmissionStatus).mockResolvedValue({
      ...PENDING_REVIEW,
      status: 'REJECTED',
      rejectionReason: 'The game uses art it has no licence for.',
    });
    renderView();
    expect(await screen.findByRole('heading', { name: 'Not accepted' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Why we cannot publish it' })).toBeTruthy();
    expect(screen.getByText('The game uses art it has no licence for.')).toBeTruthy();
  });
});
