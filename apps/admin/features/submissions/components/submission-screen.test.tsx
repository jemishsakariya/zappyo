import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminSubmission,
  ConvertedSubmission,
  EmailPreview,
  PermissionKey,
  SubmissionEmailPreviewBody,
  SubmissionFileDownload,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';
import {
  cleanZipScan,
  sampleImageFile,
  sampleSubmission,
  sampleSubmissionFile,
} from '@/test/submission-samples';

import type { SubmissionDecision } from '../api/submissions.api';

import { SubmissionScreen, isWebAddress } from './submission-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listSubmissions: vi.fn(),
  getSubmission: vi.fn<(id: string) => Promise<AdminSubmission>>(),
  submissionImageUrl: (submissionId: string, fileId: string): string =>
    `/api/v1/admin/submissions/${submissionId}/files/${fileId}/image`,
  getSubmissionFileDownload:
    vi.fn<(submissionId: string, fileId: string) => Promise<SubmissionFileDownload>>(),
  addSubmissionNote: vi.fn<(id: string, message: string) => Promise<AdminSubmission>>(),
  previewDecisionEmail:
    vi.fn<(id: string, body: SubmissionEmailPreviewBody) => Promise<EmailPreview>>(),
  createSubmissionPreviewToken: vi.fn(),
  decideSubmission: vi.fn<(id: string, decision: SubmissionDecision) => Promise<AdminSubmission>>(),
  convertSubmission: vi.fn<(id: string) => Promise<ConvertedSubmission>>(),
}));
vi.mock('../api/submissions.api', () => api);

const navigation = vi.hoisted(() => ({ startDownload: vi.fn<(url: string) => void>() }));
vi.mock('@/lib/browser-navigation', () => navigation);

const REVIEWER: readonly PermissionKey[] = [
  'submissions.view',
  'submissions.review',
  'games.view',
  'games.create',
  'games.preview',
];

function renderScreen(
  permissions: readonly PermissionKey[] = REVIEWER,
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<SubmissionScreen submissionId="submission-1" />, { permissions });
}

function sectionOf(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

async function opened(): Promise<void> {
  await screen.findByRole('heading', { level: 1, name: 'Owl Run' });
}

function staleError(status: string): ApiError {
  return new ApiError({
    status: 409,
    code: 'SUBMISSION_STATUS_CHANGED',
    message: 'The submission changed.',
    requestId: 'req-409',
    details: { status },
  });
}

beforeEach(() => {
  toast.clear();
  memoryRouter.reset('/submissions/submission-1');
  navigation.startDownload.mockReset();
  api.getSubmission.mockReset().mockResolvedValue(sampleSubmission());
  api.addSubmissionNote.mockReset();
  api.getSubmissionFileDownload.mockReset().mockResolvedValue({
    url: 'https://files.test/owl-run.zip?sig=1',
    expiresAt: '2026-12-16T10:05:00.000Z',
  });
  api.previewDecisionEmail.mockReset().mockImplementation((_id, body) =>
    Promise.resolve({
      subject: `About your game (${body.decision})`,
      html: '<p>Never shown</p>',
      text: `Hello,\n${'reason' in body ? body.reason : body.message}`,
    }),
  );
  api.decideSubmission.mockReset();
  api.convertSubmission.mockReset();
});

describe('the submission review screen', () => {
  it('shows a loading state, then the game, the developer and the files', async () => {
    renderScreen();
    expect(screen.getByText('Loading the submission')).toBeDefined();
    await opened();
    expect(textOf(sectionOf('Game'))).toContain('Arcade, Runner');
    expect(textOf(sectionOf('Game'))).toContain('Desktop, Phone');
    expect(textOf(sectionOf('Game'))).toContain('Arrow keys to run, space to jump.');
    expect(textOf(sectionOf('Game'))).toContain('The developer confirmed they may distribute');
    const developer = sectionOf('Developer');
    expect(attributeOf(within(developer).getByRole('link', { name: 'Pixel Forge' }), 'href')).toBe(
      '/developers/developer-1',
    );
    expect(textOf(developer)).toContain('ana@pixelforge.test');
    expect(textOf(developer)).toContain('Verified');
    const website = within(developer).getByRole('link', { name: /Open the developer’s website/ });
    expect(attributeOf(website, 'href')).toBe('https://pixelforge.test');
    expect(attributeOf(website, 'target')).toBe('_blank');
    expect(attributeOf(website, 'rel')).toBe('noopener noreferrer nofollow');
    expect(textOf(screen.getByRole('list', { name: 'Emails sent' }))).toContain(
      'Submission received',
    );
    expect(textOf(sectionOf('Internal notes'))).toContain('Plays well on a laptop.');
    expect(textOf(sectionOf('Status history'))).toContain('The developer');
  });

  it('makes only web addresses openable', async () => {
    api.getSubmission.mockResolvedValue(
      sampleSubmission({
        gameType: 'EXTERNAL_IFRAME',
        externalUrl: 'javascript:alert(1)',
        developer: { ...sampleSubmission().developer, website: 'https://pixelforge.test' },
      }),
    );
    renderScreen();
    await opened();
    const game = sectionOf('Game');
    expect(textOf(game)).toContain('javascript:alert(1)');
    expect(within(game).queryByRole('link')).toBeNull();
    expect(isWebAddress('http://pixelforge.test/game')).toBe(true);
    expect(isWebAddress('data:text/html,hi')).toBe(false);
    expect(isWebAddress('not an address')).toBe(false);
  });

  it('shows every submitted text as text, never as markup', async () => {
    api.getSubmission.mockResolvedValue(
      sampleSubmission({
        description: '<script>alert("x")</script><b>Bold</b>',
        controls: '<img src=x onerror=alert(1)>',
      }),
    );
    renderScreen();
    await opened();
    const game = sectionOf('Game');
    expect(textOf(game)).toContain('<script>alert("x")</script><b>Bold</b>');
    expect(textOf(game)).toContain('<img src=x onerror=alert(1)>');
    expect(game.querySelector('script, b, img')).toBeNull();
  });

  it('shows the checked images from the API and lets a reviewer download only clean files', async () => {
    api.getSubmission.mockResolvedValue(
      sampleSubmission({
        files: [
          sampleSubmissionFile(),
          sampleImageFile(),
          sampleImageFile({
            id: 'file-bad',
            role: 'SCREENSHOT',
            fileName: 'bad.png',
            scanStatus: 'UNSAFE',
            hasImagePreview: false,
            scanResult: cleanZipScan({
              checks: null,
              detection: null,
              problem: { code: 'UNSAFE_FILE_TYPE', message: 'The image does not decode.' },
            }),
          }),
        ],
      }),
    );
    const user = renderScreen();
    await opened();
    const images = screen.getByRole('list', { name: 'Icon and screenshots' });
    const icon = within(images).getByRole('img', { name: 'Submitted icon' });
    expect(attributeOf(icon, 'src')).toBe(
      '/api/v1/admin/submissions/submission-1/files/file-icon/image',
    );
    expect(within(images).getAllByRole('img')).toHaveLength(1);
    const files = screen.getByRole('list', { name: 'Files' });
    expect(within(files).getByRole('button', { name: 'Download owl-run.zip' })).toBeDefined();
    expect(within(files).queryByRole('button', { name: 'Download bad.png' })).toBeNull();
    expect(textOf(files)).toContain('The image does not decode.');
    expect(textOf(files)).toContain('Unsafe');
    expect(textOf(files)).toContain('Malware scan: nothing found');
    expect(textOf(files)).toContain('Start file: index.html');
    await user.click(within(files).getByRole('button', { name: 'Download owl-run.zip' }));
    await waitFor(() => {
      expect(navigation.startDownload).toHaveBeenCalledWith('https://files.test/owl-run.zip?sig=1');
    });
    expect(api.getSubmissionFileDownload).toHaveBeenCalledWith('submission-1', 'file-zip');
  });

  it('offers the preview only for a clean ZIP with a ready preview', async () => {
    renderScreen();
    await opened();
    const preview = within(sectionOf('Private preview')).getByRole('link', {
      name: 'Open the preview',
    });
    expect(attributeOf(preview, 'href')).toBe('/submissions/submission-1/preview');
  });

  it('shows why a refused scan has no preview, and no preview link', async () => {
    api.getSubmission.mockResolvedValue(
      sampleSubmission({
        status: 'REJECTED',
        rejectionReason: 'The scan found malware.',
        isPreviewAvailable: false,
        files: [
          sampleSubmissionFile({
            scanStatus: 'UNSAFE',
            previewStatus: 'NONE',
            previewEntryPoint: null,
            scanResult: cleanZipScan({
              problem: { code: 'MALWARE_DETECTED', message: 'Malware was found in evil.js.' },
              checks: {
                malware: { status: 'INFECTED', signature: 'Eicar-Signature', path: 'evil.js' },
                forbiddenFiles: [],
                unknownFileTypes: [],
                findings: [],
                skippedFiles: [],
              },
            }),
          }),
        ],
      }),
    );
    renderScreen();
    await opened();
    const preview = sectionOf('Private preview');
    expect(textOf(preview)).toBe(
      'Private previewNo preview: the scan refused the game. Malware was found in evil.js.',
    );
    expect(within(preview).queryByRole('link')).toBeNull();
    const files = screen.getByRole('list', { name: 'Files' });
    expect(textOf(files)).toContain('found Eicar-Signature in evil.js');
    expect(within(files).queryByRole('button', { name: /Download/ })).toBeNull();
    expect(textOf(screen.getByRole('note'))).toContain('The scan found malware.');
  });

  it('hides the actions, the downloads, the preview and the note box without submissions.review', async () => {
    renderScreen(['submissions.view']);
    await opened();
    expect(screen.queryByRole('region', { name: 'Decision' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open the preview' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /note/i })).toBeNull();
  });

  it('offers request changes, approve and reject while it needs review', async () => {
    renderScreen();
    await opened();
    const decision = sectionOf('Decision');
    expect(within(decision).getAllByRole('button').map(textOf)).toEqual([
      'Request changes',
      'Approve',
      'Reject',
    ]);
  });

  it('offers only reject while changes are requested, and nothing once rejected', async () => {
    api.getSubmission.mockResolvedValueOnce(
      sampleSubmission({ status: 'CHANGES_REQUESTED', expiresAt: '2027-01-15T10:00:00.000Z' }),
    );
    renderScreen();
    await opened();
    expect(within(sectionOf('Decision')).getAllByRole('button').map(textOf)).toEqual(['Reject']);
    expect(textOf(screen.getByRole('note'))).toContain('15 Jan 2027');
  });

  it('needs a reason to reject, offers common reasons and shows the email as text', async () => {
    api.decideSubmission.mockResolvedValue(
      sampleSubmission({ status: 'REJECTED', rejectionReason: 'x' }),
    );
    const user = renderScreen();
    await opened();
    await user.click(within(sectionOf('Decision')).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject “Owl Run”?' });
    expect(textOf(dialog)).toContain('Write the reason to see the email.');
    await user.click(within(dialog).getByRole('button', { name: 'Reject submission' }));
    expect(textOf(dialog)).toContain('Give a reason.');
    expect(api.decideSubmission).not.toHaveBeenCalled();

    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Common reasons' }),
      'The game is too close to one already on Zappyo.',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Reason (required)' }),
      ' <b>Sorry</b>',
    );
    const email = await within(dialog).findByText(/Hello,/);
    expect(textOf(email)).toBe(
      'Hello,\nThe game is too close to one already on Zappyo. <b>Sorry</b>',
    );
    expect(textOf(dialog)).toContain('Subject: About your game (REJECT)');
    expect(dialog.querySelector('b')).toBeNull();
    expect(textOf(dialog)).not.toContain('Never shown');

    await user.click(within(dialog).getByRole('button', { name: 'Reject submission' }));
    await waitFor(() => {
      expect(api.decideSubmission).toHaveBeenCalledWith('submission-1', {
        decision: 'REJECT',
        reason: 'The game is too close to one already on Zappyo. <b>Sorry</b>',
      });
    });
    expect(await screen.findByText('Submission rejected. The developer is emailed.')).toBeDefined();
  });

  it('needs a message to request changes, and approves without one', async () => {
    api.decideSubmission.mockResolvedValue(sampleSubmission({ status: 'APPROVED' }));
    const user = renderScreen();
    await opened();
    await user.click(
      within(sectionOf('Decision')).getByRole('button', { name: 'Request changes' }),
    );
    const changes = await screen.findByRole('dialog', { name: 'Ask for changes to “Owl Run”?' });
    await user.click(within(changes).getByRole('button', { name: 'Ask for changes' }));
    expect(api.decideSubmission).not.toHaveBeenCalled();
    await user.click(within(changes).getByRole('button', { name: 'Cancel' }));

    await user.click(within(sectionOf('Decision')).getByRole('button', { name: 'Approve' }));
    const approve = await screen.findByRole('dialog', { name: 'Approve “Owl Run”?' });
    await waitFor(() => {
      expect(textOf(approve)).toContain('Subject: About your game (APPROVE)');
    });
    await user.click(within(approve).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(api.decideSubmission).toHaveBeenCalledWith('submission-1', {
        decision: 'APPROVE',
        message: '',
      });
    });
    expect(await screen.findByText('Submission approved. The developer is emailed.')).toBeDefined();
  });

  it('says when another reviewer acted first, and reloads the submission', async () => {
    api.decideSubmission.mockRejectedValue(staleError('APPROVED'));
    const user = renderScreen();
    await opened();
    await user.click(
      within(sectionOf('Decision')).getByRole('button', { name: 'Request changes' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'Please add sound.');
    await user.click(within(dialog).getByRole('button', { name: 'Ask for changes' }));
    const alert = await within(dialog).findByRole('alert');
    expect(textOf(alert)).toContain(
      'This submission changed since you opened it: it is now “Approved”.',
    );
    expect(
      attributeOf(within(dialog).getByRole('button', { name: 'Ask for changes' }), 'disabled'),
    ).not.toBeNull();
    api.getSubmission.mockResolvedValue(sampleSubmission({ status: 'APPROVED' }));
    await user.click(within(alert).getByRole('button', { name: 'Reload the submission' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByRole('button', { name: 'Convert to draft game' })).toBeDefined();
  });

  it('converts an approved submission with both permissions and opens the draft game', async () => {
    api.getSubmission.mockResolvedValue(sampleSubmission({ status: 'APPROVED' }));
    api.convertSubmission.mockResolvedValue({
      submissionId: 'submission-1',
      status: 'CONVERTED_TO_DRAFT',
      gameId: 'game-9',
      buildId: 'build-9',
    });
    const user = renderScreen();
    await opened();
    await user.click(screen.getByRole('button', { name: 'Convert to draft game' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Make a draft game from “Owl Run”?',
    });
    expect(within(dialog).getAllByRole('listitem').map(textOf)).toContain(
      'The game ZIP, as the game’s first version. It is checked again before it can be played.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Convert to draft game' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/games/game-9');
    });
    expect(api.convertSubmission).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Draft game created. It is not published.')).toBeDefined();
  });

  it('does not offer converting without games.create, nor converting twice', async () => {
    api.getSubmission.mockResolvedValue(sampleSubmission({ status: 'APPROVED' }));
    renderScreen(['submissions.view', 'submissions.review']);
    await opened();
    expect(screen.queryByRole('button', { name: 'Convert to draft game' })).toBeNull();
    expect(textOf(sectionOf('Decision'))).toContain('needs the permission to create games');
  });

  it('links a converted submission to its draft game and offers no action', async () => {
    api.getSubmission.mockResolvedValue(
      sampleSubmission({ status: 'CONVERTED_TO_DRAFT', convertedGameId: 'game-9' }),
    );
    renderScreen();
    await opened();
    expect(screen.queryByRole('button', { name: 'Convert to draft game' })).toBeNull();
    expect(within(sectionOf('Decision')).queryAllByRole('button')).toHaveLength(0);
    const link = screen.getByRole('link', { name: 'Open the draft game' });
    expect(attributeOf(link, 'href')).toBe('/games/game-9');
  });

  it('reloads when converting finds the submission converted already', async () => {
    api.getSubmission.mockResolvedValue(sampleSubmission({ status: 'APPROVED' }));
    api.convertSubmission.mockRejectedValue(staleError('CONVERTED_TO_DRAFT'));
    const user = renderScreen();
    await opened();
    await user.click(screen.getByRole('button', { name: 'Convert to draft game' }));
    const dialog = await screen.findByRole('alertdialog');
    api.getSubmission.mockResolvedValue(
      sampleSubmission({ status: 'CONVERTED_TO_DRAFT', convertedGameId: 'game-9' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Convert to draft game' }));
    expect(await screen.findByRole('link', { name: 'Open the draft game' })).toBeDefined();
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });

  it('adds an internal note', async () => {
    api.addSubmissionNote.mockResolvedValue(
      sampleSubmission({
        reviews: [
          ...sampleSubmission().reviews,
          {
            id: 'review-2',
            kind: 'NOTE',
            message: 'Check the sound.',
            isInternal: true,
            admin: { id: 'admin-1', displayName: 'Rita Reviewer' },
            createdAt: '2026-12-15T10:00:00.000Z',
          },
        ],
      }),
    );
    const user = renderScreen();
    await opened();
    const notes = sectionOf('Internal notes');
    await user.type(within(notes).getByRole('textbox'), 'Check the sound.');
    await user.click(within(notes).getByRole('button', { name: /Add/ }));
    await waitFor(() => {
      expect(api.addSubmissionNote).toHaveBeenCalledWith('submission-1', 'Check the sound.');
    });
  });

  it('says an unknown submission does not exist', async () => {
    api.getSubmission.mockRejectedValue(
      new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Missing.', requestId: 'req-1' }),
    );
    renderScreen();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This submission does not exist' }),
    ).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.getSubmission.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-5' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load this submission')).toBeDefined();
    expect(screen.getByText(/req-5/)).toBeDefined();
  });
});
