import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminRedirect,
  CreateRedirectBody,
  ListRedirectsQuery,
  UpdateRedirectBody,
} from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';

import { RedirectsScreen } from './redirects-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listRedirects: vi.fn<(params: ListRedirectsQuery) => Promise<ListResult<AdminRedirect>>>(),
  createRedirect: vi.fn<(body: CreateRedirectBody) => Promise<AdminRedirect>>(),
  updateRedirect: vi.fn<(id: string, body: UpdateRedirectBody) => Promise<AdminRedirect>>(),
  deleteRedirect: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('../api/redirects.api', () => api);

function sampleRedirect(overrides: Partial<AdminRedirect> = {}): AdminRedirect {
  return {
    id: '01900000-0000-7000-8000-000000000001',
    fromPath: '/games/old-racer',
    toPath: '/games/car-racing',
    statusCode: 301,
    source: 'automatic',
    hitCount: 12,
    lastHitAt: '2026-12-15T10:00:00.000Z',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

const MANUAL = sampleRedirect({
  id: '01900000-0000-7000-8000-000000000002',
  fromPath: '/summer',
  toPath: '/collection/summer-games',
  statusCode: 302,
  source: 'manual',
  hitCount: 1,
});

function pageOf(rows: AdminRedirect[]): ListResult<AdminRedirect> {
  return { data: rows, meta: { page: 1, pageSize: 24, total: rows.length, totalPages: 1 } };
}

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-4' });
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<RedirectsScreen />, { permissions: ['redirects.manage'] });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

/** The table row of a redirect, by its old path. */
async function rowOf(fromPath: string): Promise<HTMLElement> {
  const row = (await screen.findByRole('button', { name: fromPath })).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${fromPath}.`);
  }
  return row;
}

async function openNew(user: ReturnType<typeof renderInPanel>): Promise<HTMLElement> {
  await screen.findByRole('button', { name: '/summer' });
  await user.click(screen.getByRole('button', { name: 'New redirect' }));
  return screen.findByRole('dialog', { name: 'New redirect' });
}

async function fill(
  user: ReturnType<typeof renderInPanel>,
  dialog: HTMLElement,
  fromPath: string,
  toPath: string,
): Promise<void> {
  await user.type(within(dialog).getByLabelText('Old path (required)'), fromPath);
  await user.type(within(dialog).getByLabelText('New path (required)'), toPath);
}

beforeEach(() => {
  memoryRouter.reset('/seo/redirects');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.listRedirects.mockResolvedValue(pageOf([sampleRedirect(), MANUAL]));
  api.createRedirect.mockImplementation((body) =>
    Promise.resolve(sampleRedirect({ ...body, source: 'manual', hitCount: 0 })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the redirects table', () => {
  it('shows each redirect with its paths, kind, use and how it was made', async () => {
    renderScreen();
    const cells = within(await rowOf('/games/old-racer'));
    expect(cells.getByText('/games/car-racing')).toBeDefined();
    expect(cells.getByText('Permanent (301)')).toBeDefined();
    expect(cells.getByText('12 visits')).toBeDefined();
    expect(cells.getByText('Automatic')).toBeDefined();
    const manual = within(await rowOf('/summer'));
    expect(manual.getByText('Temporary (302)')).toBeDefined();
    expect(manual.getByText('1 visit')).toBeDefined();
  });

  it('searches by path and filters by how a redirect was made', async () => {
    const user = renderScreen();
    await screen.findByRole('button', { name: '/summer' });
    await user.type(screen.getByLabelText('Search by path'), 'racer');
    await waitFor(() => {
      expect(api.listRedirects).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'racer' }),
        expect.anything(),
      );
    });
    await user.selectOptions(screen.getByLabelText('Made'), 'manual');
    await waitFor(() => {
      expect(api.listRedirects).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'racer', source: 'manual' }),
        expect.anything(),
      );
    });
  });

  it('says so when there are none yet, with a way to add one', async () => {
    api.listRedirects.mockResolvedValue(pageOf([]));
    renderScreen();
    expect(await screen.findByText('No redirects yet')).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'New redirect' })).toHaveLength(2);
  });
});

describe('adding a redirect', () => {
  it('needs paths of this site that start with /, before sending anything', async () => {
    const user = renderScreen();
    const dialog = await openNew(user);
    await fill(user, dialog, 'games/old', 'https://elsewhere.example/x');
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    expect(
      await within(dialog).findAllByText(
        'Enter a path on this site that starts with /, not a full address.',
      ),
    ).toHaveLength(2);
    expect(api.createRedirect).not.toHaveBeenCalled();
  });

  it('refuses a redirect to its own address', async () => {
    const user = renderScreen();
    const dialog = await openNew(user);
    await fill(user, dialog, '/Games/Old/', '/games/old');
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    expect(
      await within(dialog).findByText('Send it to another address than the one it starts from.'),
    ).toBeDefined();
    expect(api.createRedirect).not.toHaveBeenCalled();
  });

  it('sends the paths as the website has them, permanent unless chosen otherwise', async () => {
    const user = renderScreen();
    const dialog = await openNew(user);
    await fill(user, dialog, '/Games/Old-Name/', '/games/new-name');
    await user.click(within(dialog).getByRole('radio', { name: 'Temporary (302)' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.createRedirect).toHaveBeenCalledWith({
      fromPath: '/games/old-name',
      toPath: '/games/new-name',
      statusCode: 302,
    });
    expect(successToasts()).toEqual(['Redirect added. The website updates within a few seconds.']);
    expect(screen.queryByText(/Redirects never chain/)).toBeNull();
  });

  it('puts a loop on the new path, and keeps the dialog open', async () => {
    api.createRedirect.mockRejectedValue(
      apiError(422, 'REDIRECT_LOOP', 'This redirect would lead back to its own address.'),
    );
    const user = renderScreen();
    const dialog = await openNew(user);
    await fill(user, dialog, '/games/car-racing', '/games/old-racer');
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    expect(
      await within(dialog).findByText('This redirect would lead back to its own address.'),
    ).toBeDefined();
    expect(within(dialog).getByLabelText('New path (required)').getAttribute('aria-invalid')).toBe(
      'true',
    );
  });

  it('puts a live page or a taken old path on the old path', async () => {
    api.createRedirect
      .mockRejectedValueOnce(
        apiError(
          409,
          'REDIRECT_FROM_LIVE_PAGE',
          'A page the public can see has this address. A redirect would hide it.',
        ),
      )
      .mockRejectedValueOnce(
        apiError(409, 'ALREADY_EXISTS', 'Another redirect already starts at this address.'),
      );
    const user = renderScreen();
    const dialog = await openNew(user);
    await fill(user, dialog, '/games/car-racing', '/games/new');
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    expect(
      await within(dialog).findByText(
        'A page the public can see has this address. A redirect would hide it.',
      ),
    ).toBeDefined();
    expect(within(dialog).getByLabelText('Old path (required)').getAttribute('aria-invalid')).toBe(
      'true',
    );
    await user.type(within(dialog).getByLabelText('Old path (required)'), '-x');
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    expect(
      await within(dialog).findByText('Another redirect already starts at this address.'),
    ).toBeDefined();
  });

  it('says when the target redirected on, so the redirect goes straight to the final page', async () => {
    api.createRedirect.mockResolvedValue(
      sampleRedirect({ fromPath: '/racer', toPath: '/games/car-racing', source: 'manual' }),
    );
    const user = renderScreen();
    const dialog = await openNew(user);
    await fill(user, dialog, '/racer', '/games/old-racer');
    await user.click(within(dialog).getByRole('button', { name: 'Add redirect' }));
    const message = await screen.findByText(/Redirects never chain/);
    const notice = message.closest('[role="status"]');
    if (!(notice instanceof HTMLElement)) {
      throw new Error('The notice is not a status region.');
    }
    expect(message.textContent).toBe(
      '/games/old-racer already redirects to /games/car-racing, so the redirect from /racer goes straight to /games/car-racing. Redirects never chain.',
    );
    await user.click(within(notice).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/Redirects never chain/)).toBeNull();
  });
});

describe('changing a redirect', () => {
  it('says an automatic one becomes manual, and saves the whole form with its updatedAt', async () => {
    api.updateRedirect.mockResolvedValue(sampleRedirect({ source: 'manual' }));
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: '/games/old-racer' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit redirect' });
    expect(within(dialog).getByText(/Saving makes it a manual redirect/)).toBeDefined();
    expect(within(dialog).getByLabelText('Old path (required)')).toHaveProperty(
      'value',
      '/games/old-racer',
    );
    expect(within(dialog).getByRole('radio', { name: 'Permanent (301)' })).toHaveProperty(
      'checked',
      true,
    );
    const target = within(dialog).getByLabelText('New path (required)');
    await user.clear(target);
    await user.type(target, '/games/car-racing-2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateRedirect).toHaveBeenCalledWith('01900000-0000-7000-8000-000000000001', {
        fromPath: '/games/old-racer',
        toPath: '/games/car-racing-2',
        statusCode: 301,
        updatedAt: '2026-12-01T10:00:00.000Z',
      });
    });
  });

  it('deletes one after asking', async () => {
    api.deleteRedirect.mockResolvedValue(undefined);
    const user = renderScreen();
    await screen.findByRole('button', { name: '/summer' });
    await user.click(screen.getByRole('button', { name: 'Actions for /summer' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Delete…' }),
    );
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Delete the redirect from /summer?',
    });
    await user.click(within(confirm).getByRole('button', { name: 'Delete redirect' }));
    await waitFor(() => {
      expect(api.deleteRedirect).toHaveBeenCalledWith('01900000-0000-7000-8000-000000000002');
    });
    expect(successToasts()).toEqual([
      'Redirect from /summer deleted. The website updates within a few seconds.',
    ]);
  });
});
