import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SubmissionPreview, SubmissionScreen, SubmissionsScreen } from '@/features/submissions';
import type { PermissionRule } from '@/lib/permissions';

import SubmissionPreviewPage, { metadata as previewMetadata } from './[submissionId]/preview/page';
import SubmissionPage, { metadata as submissionMetadata } from './[submissionId]/page';
import SubmissionsPage, { metadata as submissionsMetadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);
vi.mock('@/lib/env', () => ({
  getEnv: () => ({
    adminOrigin: 'https://admin.zappyo.games',
    gameDomain: 'play.zappyo.games',
    gameDomainProtocol: 'https',
  }),
}));

const params = Promise.resolve({ submissionId: 'submission-1' });

/** The child of a page's fragment drawn by `component`. */
function partOf<Props>(
  page: ReactElement<{ children?: ReactNode }>,
  component: unknown,
): ReactElement<Props> | undefined {
  return Children.toArray(page.props.children)
    .filter(isValidElement)
    .find((child): child is ReactElement<Props> => child.type === component);
}

describe('the submission routes', () => {
  it('gate the queue and the review by submissions.view, the preview by submissions.review', async () => {
    permissions.requirePermission.mockReset().mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(SubmissionsPage()).rejects.toThrow('NEXT_REDIRECT');
    await expect(SubmissionPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    await expect(SubmissionPreviewPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission.mock.calls).toEqual([
      ['submissions.view'],
      ['submissions.view'],
      ['submissions.review'],
    ]);
  });

  it('draw the queue, the review and the preview with the id from the address', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await SubmissionsPage()).type).toBe(SubmissionsScreen);
    expect(submissionsMetadata.title).toBe('Submissions');
    const review = partOf<{ submissionId: string }>(
      await SubmissionPage({ params }),
      SubmissionScreen,
    );
    expect(review?.props).toEqual({ submissionId: 'submission-1' });
    expect(submissionMetadata.title).toBe('Submission');
    const preview = partOf<{ submissionId: string }>(
      await SubmissionPreviewPage({ params }),
      SubmissionPreview,
    );
    expect(preview?.props).toEqual({
      submissionId: 'submission-1',
      hosting: {
        gameDomain: 'play.zappyo.games',
        protocol: 'https',
        siteOrigin: 'https://admin.zappyo.games',
      },
    });
    expect(previewMetadata.title).toBe('Submission preview');
  });
});
