import { screen, waitFor } from '@testing-library/react';
import type { AdminGame, CreateGameBody } from '@zappyo/validation';
import { createQueryClient } from '@/services/query-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { NewGameScreen } from './create-game-form';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listGames: vi.fn(),
  listGameCategories: vi.fn(),
  runBulkGames: vi.fn(),
  orderGames: vi.fn(),
  createGame: vi.fn<(body: CreateGameBody) => Promise<AdminGame>>(),
  findGameSlugs: vi.fn<(text: string) => Promise<Set<string>>>(),
}));
vi.mock('../api/games.api', () => api);

const TAKEN = 'Another game already uses this slug.';

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-9' });
}

function renderForm(client = createQueryClient()): ReturnType<typeof renderInPanel> {
  return renderInPanel(<NewGameScreen />, {
    permissions: ['games.view', 'games.create'],
    client,
  });
}

/** Types the title, which fills in the slug. */
async function typeTitle(user: ReturnType<typeof renderInPanel>, title: string): Promise<void> {
  await user.type(screen.getByLabelText('Title (required)'), title);
}

beforeEach(() => {
  memoryRouter.reset('/games/new');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
});

describe('the new game form', () => {
  it('makes the slug from the title, creates a ZIP game and opens its Builds tab', async () => {
    const created = sampleAdminGame();
    api.createGame.mockResolvedValue(created);
    const user = renderForm();
    expect(screen.getByRole('heading', { level: 1, name: 'New game' })).toBeDefined();
    await typeTitle(user, 'Car Racing!');
    expect(screen.getByLabelText('Slug (required)')).toHaveProperty('value', 'car-racing');
    // The website address the slug ends.
    expect(screen.getByText('/games/')).toBeDefined();
    // ZIP upload is chosen until the admin picks another way.
    expect(screen.getByRole('group', { name: 'How the game is added (required)' })).toBeDefined();
    expect(screen.getByRole('radio', { name: 'ZIP upload' })).toHaveProperty('checked', true);

    await user.click(screen.getByRole('button', { name: 'Create game' }));
    await waitFor(() => {
      expect(api.createGame).toHaveBeenCalledWith({
        title: 'Car Racing!',
        slug: 'car-racing',
        integrationMethod: 'ZIP_UPLOAD',
      });
    });
    expect(memoryRouter.push).toHaveBeenCalledWith(`/games/${created.id}/builds`);
    expect(await screen.findByText('Game created')).toBeDefined();
  });

  it('opens an external game on its Game configuration tab', async () => {
    const created = sampleAdminGame({ integrationMethod: 'EXTERNAL_URL' });
    api.createGame.mockResolvedValue(created);
    const user = renderForm();
    await typeTitle(user, 'Car Racing');
    await user.click(screen.getByRole('radio', { name: 'External URL' }));
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    await waitFor(() => {
      expect(api.createGame).toHaveBeenCalledWith(
        expect.objectContaining({ integrationMethod: 'EXTERNAL_URL' }),
      );
    });
    expect(memoryRouter.push).toHaveBeenCalledWith(`/games/${created.id}/configuration`);
  });

  it('explains each way of adding a game under its choice', () => {
    renderForm();
    const folder = screen.getByRole('radio', { name: 'Folder upload' });
    expect(folder.getAttribute('aria-describedby')).not.toBeNull();
    const help = document.getElementById(folder.getAttribute('aria-describedby') ?? '');
    expect(help?.textContent).toBe(
      'The exported game folder itself, with its files and subfolders as they are.',
    );
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('puts a taken slug on the slug field with a free one to try', async () => {
    api.createGame.mockRejectedValue(apiError(409, 'SLUG_TAKEN', TAKEN));
    api.findGameSlugs.mockResolvedValue(new Set(['car-racing', 'car-racing-2', 'car-racing-pro']));
    const user = renderForm();
    await typeTitle(user, 'Car Racing');
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    expect(await screen.findByText(`${TAKEN} Try "car-racing-3".`)).toBeDefined();
    expect(api.findGameSlugs).toHaveBeenCalledWith('car-racing');
    expect(screen.getByLabelText('Slug (required)').getAttribute('aria-invalid')).toBe('true');
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });

  it('suggests from the slug as typed, adding a number even to one that ends in a number', async () => {
    api.createGame.mockRejectedValue(apiError(409, 'SLUG_TAKEN', TAKEN));
    api.findGameSlugs.mockResolvedValue(new Set());
    const user = renderForm();
    await typeTitle(user, 'Car Racing 2');
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    expect(await screen.findByText(`${TAKEN} Try "car-racing-2-2".`)).toBeDefined();
  });

  it('marks the game lists as out of date once a game is created', async () => {
    const client = createQueryClient();
    client.setQueryData(['games', 'list', { page: 1 }], { data: [], meta: {} });
    api.createGame.mockResolvedValue(sampleAdminGame());
    const user = renderForm(client);
    await typeTitle(user, 'Car Racing');
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalled();
    });
    expect(client.getQueryState(['games', 'list', { page: 1 }])?.isInvalidated).toBe(true);
  });

  it('says only that the slug is taken when the other games cannot be read', async () => {
    api.createGame.mockRejectedValue(apiError(409, 'SLUG_TAKEN', TAKEN));
    api.findGameSlugs.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'Down.'));
    const user = renderForm();
    await typeTitle(user, 'Car Racing');
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    expect(await screen.findByText(TAKEN)).toBeDefined();
    expect(screen.getByLabelText('Slug (required)').getAttribute('aria-invalid')).toBe('true');
  });

  it('shows any other refusal in the form banner, without a suggestion', async () => {
    api.createGame.mockRejectedValue(apiError(403, 'FORBIDDEN', 'You do not have permission.'));
    const user = renderForm();
    await typeTitle(user, 'Car Racing');
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    expect(await screen.findByText(/You do not have permission/)).toBeDefined();
    expect(api.findGameSlugs).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Slug (required)').getAttribute('aria-invalid')).toBeNull();
  });

  it('needs a title before sending anything', async () => {
    const user = renderForm();
    // A change elsewhere, so the form can be sent.
    await user.click(screen.getByRole('radio', { name: 'Custom configuration' }));
    await user.click(screen.getByRole('button', { name: 'Create game' }));
    expect((await screen.findAllByText('Must not be empty.')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Title (required)').getAttribute('aria-invalid')).toBe('true');
    expect(api.createGame).not.toHaveBeenCalled();
  });

  it('goes back to the games on Cancel', async () => {
    const user = renderForm();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(memoryRouter.push).toHaveBeenCalledWith('/games');
  });
});
