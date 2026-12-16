import { screen } from '@testing-library/react';
import type { AdminSubmissionListItem, ListSubmissionsQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';
import { sampleSubmissionListItem } from '@/test/submission-samples';

import { SubmissionsScreen } from './submissions-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listSubmissions:
    vi.fn<(params: ListSubmissionsQuery) => Promise<ListResult<AdminSubmissionListItem>>>(),
}));
vi.mock('../api/submissions.api', () => api);

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<SubmissionsScreen />, { permissions: ['submissions.view'] });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T10:00:00.000Z'));
  memoryRouter.reset('/submissions');
  api.listSubmissions.mockReset().mockResolvedValue(
    pageOf([
      sampleSubmissionListItem(),
      sampleSubmissionListItem({
        id: 'submission-2',
        gameTitle: '<script>alert(1)</script> Racer',
        gameType: 'EXTERNAL_IFRAME',
        status: 'PENDING_REVIEW',
        scanSummary: 'NO_FILES',
        duplicateOfSubmissionId: 'submission-0',
      }),
    ]),
  );
  return () => {
    vi.useRealTimers();
  };
});

describe('the submissions queue', () => {
  it('shows a loading state, then the submissions that need review, oldest first', async () => {
    renderScreen();
    expect(screen.getByText('Loading the submissions')).toBeDefined();
    const link = await screen.findByRole('link', { name: 'Owl Run' });
    expect(attributeOf(link, 'href')).toBe('/submissions/submission-1');
    const row = link.closest('tr');
    expect(textOf(row)).toContain('Pixel Forge');
    expect(textOf(row)).toContain('ana@pixelforge.test');
    expect(textOf(row)).toContain('HTML5');
    expect(textOf(row)).toContain('Needs review');
    expect(textOf(row)).toContain('Clean');
    expect(textOf(row)).toContain('14 Dec 2026');
    expect(textOf(row)).toContain('2 days');
    expect(api.listSubmissions).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'PENDING_REVIEW', sort: 'createdAt' }),
      expect.anything(),
    );
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeDefined();
    expect(textOf(screen.getByRole('combobox', { name: 'Status' }))).toContain(
      'Status: needs review',
    );
  });

  it('shows a title with markup as text, and marks a game sent before', async () => {
    renderScreen();
    const link = await screen.findByRole('link', { name: '<script>alert(1)</script> Racer' });
    const row = link.closest('tr');
    expect(row?.querySelector('script')).toBeNull();
    expect(textOf(row)).toContain('Sent before by this developer');
    expect(textOf(row)).toContain('No files');
  });

  it('sends no status for all statuses, and a chosen status through the address', async () => {
    const user = renderScreen();
    await screen.findByRole('link', { name: 'Owl Run' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'ALL');
    expect(memoryRouter.current()).toBe('/submissions?status=ALL');
    expect(api.listSubmissions.mock.lastCall?.[0]).not.toHaveProperty('status');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'APPROVED');
    expect(api.listSubmissions).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'APPROVED' }),
      expect.anything(),
    );
    await user.selectOptions(screen.getByRole('combobox', { name: 'Game type' }), 'HTML5');
    expect(api.listSubmissions).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'APPROVED', gameType: 'HTML5' }),
      expect.anything(),
    );
  });

  it('shows the empty state', async () => {
    api.listSubmissions.mockResolvedValue(pageOf([]));
    renderScreen();
    expect(await screen.findByText('Nothing needs review')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listSubmissions.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-7' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the submissions')).toBeDefined();
    expect(screen.getByText(/req-7/)).toBeDefined();
  });
});
