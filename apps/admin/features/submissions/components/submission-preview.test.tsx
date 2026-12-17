import { screen } from '@testing-library/react';
import type { FrameHosting } from '@zappyo/game-adapters';
import type { AdminSubmission, PreviewToken } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf } from '@/test/dom-text';
import {
  sampleSubmission,
  sampleSubmissionFile,
  samplePreviewUrl,
} from '@/test/submission-samples';

import { SubmissionPreview } from './submission-preview';

const api = vi.hoisted(() => ({
  listSubmissions: vi.fn(),
  getSubmission: vi.fn<(id: string) => Promise<AdminSubmission>>(),
  submissionImageUrl: (submissionId: string, fileId: string): string =>
    `/api/v1/admin/submissions/${submissionId}/files/${fileId}/image`,
  createSubmissionPreviewToken: vi.fn<(id: string) => Promise<PreviewToken>>(),
}));
vi.mock('../api/submissions.api', () => api);

const navigation = vi.hoisted(() => ({ loadPage: vi.fn<(url: string) => void>() }));
vi.mock('@/lib/browser-navigation', () => navigation);

const HOSTING: FrameHosting = {
  gameDomain: 'games.localhost:8080',
  protocol: 'http',
  siteOrigin: 'http://localhost:3001',
};
const TOKEN: PreviewToken = { url: samplePreviewUrl(), expiresAt: '2099-01-01T10:15:00.000Z' };

function renderPreview(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<SubmissionPreview submissionId="submission-1" hosting={HOSTING} />, {
    permissions: ['submissions.view', 'submissions.review'],
  });
}

beforeEach(() => {
  api.getSubmission.mockReset().mockResolvedValue(sampleSubmission());
  api.createSubmissionPreviewToken.mockReset().mockResolvedValue(TOKEN);
  navigation.loadPage.mockReset();
  vi.stubGlobal('matchMedia', (query: string) =>
    Object.assign(new EventTarget(), { matches: query === '(any-pointer: fine)', media: query }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the submission preview', () => {
  it('shows the frame as a loading shape until the submission arrives (P8-AD-08)', async () => {
    api.getSubmission.mockReturnValue(new Promise(() => undefined));
    renderPreview();
    const region = (await screen.findByText('Loading the submission')).closest('[aria-busy]');
    expect(region?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(/…$/)).toBeNull();
  });

  it('says it is untrusted, and plays the game from its private address', async () => {
    const user = renderPreview();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Preview of “Owl Run”' }),
    ).toBeTruthy();
    expect(screen.getByText('Private preview')).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('treat it as untrusted');
    expect(attributeOf(screen.getByRole('link', { name: 'Back to the submission' }), 'href')).toBe(
      '/submissions/submission-1',
    );
    await user.click(await screen.findByRole('button', { name: 'Play Owl Run' }));
    expect(attributeOf(document.querySelector('iframe'), 'src')).toBe(TOKEN.url);
    expect(api.createSubmissionPreviewToken).toHaveBeenCalledWith('submission-1');
  });

  it('asks for no address when the scan refused the game, and says why', async () => {
    api.getSubmission.mockResolvedValue(
      sampleSubmission({
        isPreviewAvailable: false,
        files: [sampleSubmissionFile({ scanStatus: 'UNSAFE', previewStatus: 'NONE' })],
      }),
    );
    renderPreview();
    const notice = await screen.findByText(/No preview: the scan refused the game/);
    expect(notice.getAttribute('role')).toBe('status');
    expect(api.createSubmissionPreviewToken).not.toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('refuses to frame an address off the game domain', async () => {
    api.createSubmissionPreviewToken.mockResolvedValue({
      ...TOKEN,
      url: samplePreviewUrl().replace('games.localhost', 'evil.test'),
    });
    renderPreview();
    expect(await screen.findByText(/does not belong to the game domain/)).toBeTruthy();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('shows a refused address with Try again', async () => {
    api.createSubmissionPreviewToken.mockRejectedValueOnce(
      new ApiError({ status: 403, code: 'FORBIDDEN', message: 'No.', requestId: 'req-3' }),
    );
    const user = renderPreview();
    expect(await screen.findByText(/We could not load the preview address/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Play Owl Run' })).toBeTruthy();
  });

  it('says an unknown submission does not exist', async () => {
    api.getSubmission.mockRejectedValue(
      new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Missing.', requestId: 'req-1' }),
    );
    renderPreview();
    expect(await screen.findByText('This submission does not exist.')).toBeTruthy();
  });
});
