import { screen, within } from '@testing-library/react';
import type { AdminDeveloperListItem, ListDevelopersQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { sampleDeveloperListItem } from '@/test/developer-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { DevelopersScreen } from './developers-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listDevelopers:
    vi.fn<(params: ListDevelopersQuery) => Promise<ListResult<AdminDeveloperListItem>>>(),
  getDeveloper: vi.fn(),
  updateDeveloper: vi.fn(),
}));
vi.mock('../api/developers.api', () => api);

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<DevelopersScreen />, { permissions: ['submissions.view'] });
}

beforeEach(() => {
  memoryRouter.reset('/developers');
  api.listDevelopers.mockReset().mockResolvedValue(
    pageOf([
      sampleDeveloperListItem(),
      sampleDeveloperListItem({
        id: 'developer-2',
        name: '<i>Solo</i> Studio',
        contactName: '',
        email: 'solo@example.test',
        isEmailVerified: false,
        submissionsCount: 1,
        gamesCount: 0,
        lastSubmissionAt: null,
      }),
    ]),
  );
});

describe('the developers list', () => {
  it('shows a loading state, then each developer with counts, linking to their page', async () => {
    renderScreen();
    expect(screen.getByText('Loading the developers')).toBeDefined();
    const link = await screen.findByRole('link', { name: 'Pixel Forge' });
    expect(attributeOf(link, 'href')).toBe('/developers/developer-1');
    const first = link.closest('tr');
    expect(textOf(first)).toContain('Ana Pixel');
    expect(textOf(first)).toContain('ana@pixelforge.test');
    expect(textOf(first)).toContain('Verified');
    expect(textOf(first)).toContain('14 Dec 2026');
    // A name is text, never markup.
    const second = screen.getByRole('link', { name: '<i>Solo</i> Studio' }).closest('tr');
    expect(textOf(second)).toContain('Not verified');
    expect(textOf(second)).toContain('Never');
    expect(api.listDevelopers).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, sort: '-createdAt' },
      expect.anything(),
    );
    expect(screen.queryByRole('link', { name: /New/ })).toBeNull();
  });

  it('filters by verified email and sorts by name through the address', async () => {
    const user = renderScreen();
    await screen.findByRole('link', { name: 'Pixel Forge' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Email' }), 'false');
    expect(memoryRouter.current()).toBe('/developers?verified=false');
    expect(api.listDevelopers).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, sort: '-createdAt', verified: 'false' },
      expect.anything(),
    );
    const table = screen.getByRole('table', { name: 'Developers' });
    await user.click(within(table).getByRole('button', { name: /Developer/ }));
    expect(memoryRouter.current()).toContain('sort=name');
  });

  it('shows the empty state', async () => {
    api.listDevelopers.mockResolvedValue(pageOf([]));
    renderScreen();
    expect(await screen.findByText('No developers yet')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listDevelopers.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-4' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the developers')).toBeDefined();
    expect(screen.getByText(/req-4/)).toBeDefined();
  });
});
