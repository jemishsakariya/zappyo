import { screen, within } from '@testing-library/react';
import type { InboxCounts, PermissionKey } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import { WaitingForYou, waitingLines } from './waiting-for-you';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string) => Promise<InboxCounts>>(),
  setCsrfToken: vi.fn(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const ALL: PermissionKey[] = ['submissions.view', 'contact.manage', 'reports.manage'];

beforeEach(() => {
  client.get.mockReset();
});

describe('waitingLines', () => {
  it('keeps the counts the admin may see, zeros included, in the sidebar’s order', () => {
    expect(
      waitingLines({ submissionsPendingReview: null, contactOpen: 0, gameReportsOpen: 4 }).map(
        (line) => [line.label, line.count, line.href],
      ),
    ).toEqual([
      ['Open contact messages', 0, '/inbox/contact'],
      ['Open game reports', 4, '/inbox/game-reports'],
    ]);
  });
});

describe('Waiting for you', () => {
  it('shows each count linked to its list', async () => {
    client.get.mockResolvedValue({
      submissionsPendingReview: 2,
      contactOpen: 5,
      gameReportsOpen: null,
    });
    renderInPanel(<WaitingForYou />, { permissions: ALL });
    const review = await screen.findByRole('link', { name: /Submissions to review/ });
    expect(textOf(review)).toBe('Submissions to review2');
    expect(attributeOf(review, 'href')).toBe('/submissions');
    expect(textOf(screen.getByRole('link', { name: /Open contact messages/ }))).toContain('5');
    expect(screen.queryByRole('link', { name: /Open game reports/ })).toBeNull();
    expect(client.get).toHaveBeenCalledWith('/inbox-counts', expect.anything(), expect.anything());
  });

  it('says when nothing is waiting', async () => {
    client.get.mockResolvedValue({
      submissionsPendingReview: 0,
      contactOpen: 0,
      gameReportsOpen: 0,
    });
    renderInPanel(<WaitingForYou />, { permissions: ALL });
    expect(await screen.findByText('Nothing is waiting. All done.')).toBeDefined();
  });

  it('shows a loading state, then the error with Try again', async () => {
    client.get.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-4' }),
    );
    renderInPanel(<WaitingForYou />, { permissions: ALL });
    expect(screen.getByText('Loading what is waiting')).toBeDefined();
    const region = screen.getByRole('region', { name: 'Waiting for you' });
    expect(await within(region).findByText(/req-4/)).toBeDefined();
    expect(within(region).getByRole('button', { name: /Try again/ })).toBeDefined();
  });
});
