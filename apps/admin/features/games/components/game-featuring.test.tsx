import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminGame,
  AdminGameListItem,
  AdminHomepageSection,
  ListGamesQuery,
  PermissionKey,
  UpdateGameBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { gamePage, sampleAdminGame, sampleGame } from '@/test/game-samples';
import { sampleSection, sampleSectionGame } from '@/test/homepage-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameFeaturedSection } from './game-featured-section';
import { GamesScreen } from './games-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listGames: vi.fn<(params: ListGamesQuery) => Promise<ListResult<AdminGameListItem>>>(),
  listGameCategories: vi.fn().mockResolvedValue([]),
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  updateGame: vi.fn<(gameId: string, body: UpdateGameBody) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const homepage = vi.hoisted(() => ({
  listSections: vi.fn<() => Promise<AdminHomepageSection[]>>(),
}));
vi.mock('@/features/homepage/api/homepage.api', () => homepage);

const UPDATED_AT = '2026-12-01T10:00:00.000Z';
const EDITORS: PermissionKey[] = ['games.view', 'games.edit'];

let stored: AdminGameListItem[] = [];

function messages(kind: 'success' | 'error'): string[] {
  return currentToasts()
    .filter((item) => item.kind === kind)
    .map((item) => item.message);
}

async function pickFromMenu(
  user: ReturnType<typeof renderInPanel>,
  title: string,
  action: string,
): Promise<void> {
  await screen.findByRole('link', { name: title });
  await user.click(screen.getByRole('button', { name: `Actions for ${title}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
}

beforeEach(() => {
  memoryRouter.reset('/games');
  toast.clear();
  api.listGames.mockReset();
  api.updateGame.mockReset();
  api.getGame.mockReset();
  homepage.listSections.mockReset();
  stored = [
    sampleGame({
      id: 'car-racing',
      title: 'Car Racing',
      status: 'PUBLISHED',
      updatedAt: UPDATED_AT,
    }),
    sampleGame({ id: 'puzzle-box', title: 'Puzzle Box', status: 'DRAFT' }),
    sampleGame({ id: 'kart-cup', title: 'Kart Cup', status: 'PUBLISHED', isFeatured: true }),
  ];
  api.listGames.mockImplementation((params) => Promise.resolve(gamePage(stored, params)));
  api.updateGame.mockImplementation((gameId, body) => {
    stored = stored.map((game) =>
      game.id === gameId ? { ...game, isFeatured: body.isFeatured ?? game.isFeatured } : game,
    );
    return Promise.resolve(sampleAdminGame({ id: gameId, isFeatured: body.isFeatured ?? false }));
  });
});

describe('featuring from the games list', () => {
  it('features a published game with the updatedAt of its row, and marks it', async () => {
    const user = renderInPanel(<GamesScreen />, { permissions: EDITORS });
    await pickFromMenu(user, 'Car Racing', 'Feature');
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledWith('car-racing', {
        isFeatured: true,
        updatedAt: UPDATED_AT,
      });
    });
    expect(messages('success')).toContain(
      'Car Racing is featured. The website updates within a few seconds.',
    );
    const row = (await screen.findByRole('link', { name: 'Car Racing' })).closest('tr');
    await waitFor(() => {
      expect(within(row ?? document.body).getByText('Featured')).toBeDefined();
    });
  });

  it('says why a game that is not published cannot be featured, and saves nothing', async () => {
    const user = renderInPanel(<GamesScreen />, { permissions: EDITORS });
    await pickFromMenu(user, 'Puzzle Box', 'Feature');
    await waitFor(() => {
      expect(messages('error')).toContain(
        'Only a published game can be featured: the homepage shows published games only. Publish it first.',
      );
    });
    expect(api.updateGame).not.toHaveBeenCalled();
  });

  it('unfeatures a featured game', async () => {
    const user = renderInPanel(<GamesScreen />, { permissions: EDITORS });
    await pickFromMenu(user, 'Kart Cup', 'Unfeature');
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledWith(
        'kart-cup',
        expect.objectContaining({ isFeatured: false }),
      );
    });
  });

  it('offers no Feature action without games.edit', async () => {
    const user = renderInPanel(<GamesScreen />, { permissions: ['games.view'] });
    await screen.findByRole('link', { name: 'Car Racing' });
    await user.click(screen.getByRole('button', { name: 'Actions for Car Racing' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: 'Feature' })).toBeNull();
  });

  it('filters by the featured flag on the server', async () => {
    memoryRouter.reset('/games?featured=true');
    renderInPanel(<GamesScreen />, { permissions: EDITORS });
    expect(await screen.findByRole('link', { name: 'Kart Cup' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Car Racing' })).toBeNull();
    expect(api.listGames).toHaveBeenCalledWith(
      expect.objectContaining({ featured: 'true' }),
      expect.anything(),
    );
  });
});

describe('the featured switch on the Publication tab', () => {
  function renderSection(
    game: AdminGame,
    {
      canEdit = true,
      permissions = EDITORS,
    }: { canEdit?: boolean; permissions?: PermissionKey[] } = {},
  ): ReturnType<typeof renderInPanel> {
    return renderInPanel(<GameFeaturedSection game={game} canEdit={canEdit} />, { permissions });
  }

  it('features a published game with the updatedAt it loaded', async () => {
    const game = sampleAdminGame({ status: 'PUBLISHED' });
    const user = renderSection(game);
    const toggle = screen.getByRole('switch', { name: 'Featured' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    await user.click(toggle);
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledWith(game.id, {
        isFeatured: true,
        updatedAt: game.updatedAt,
      });
    });
    expect(messages('success')[0]).toMatch(/is featured\./);
  });

  it('is off for a game that is not published, and says why', () => {
    renderSection(sampleAdminGame({ status: 'DRAFT' }));
    const toggle = screen.getByRole('switch', { name: 'Featured' });
    expect(toggle).toHaveProperty('disabled', true);
    expect(toggle.getAttribute('aria-describedby')).not.toBeNull();
    expect(screen.getByText(/Only a published game can be featured/)).toBeDefined();
  });

  it('can still unfeature a featured game that is no longer published', () => {
    renderSection(sampleAdminGame({ status: 'HIDDEN', isFeatured: true }));
    expect(screen.getByRole('switch', { name: 'Featured' })).toHaveProperty('disabled', false);
  });

  it('is read-only without games.edit', () => {
    renderSection(sampleAdminGame({ status: 'PUBLISHED' }), {
      canEdit: false,
      permissions: ['games.view'],
    });
    expect(screen.getByRole('switch', { name: 'Featured' })).toHaveProperty('disabled', true);
  });

  it('names the hand-picked homepage sections that list the game, with homepage.manage', async () => {
    const game = sampleAdminGame({ status: 'PUBLISHED' });
    homepage.listSections.mockResolvedValue([
      sampleSection({
        id: 'featured',
        title: 'Featured',
        type: 'FEATURED',
        games: [sampleSectionGame({ id: game.id, title: game.title })],
      }),
      sampleSection(),
    ]);
    renderSection(game, { permissions: [...EDITORS, 'homepage.manage'] });
    expect(await screen.findByText(/Hand-picked in: Featured\./)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Change the homepage' }).getAttribute('href')).toBe(
      '/homepage',
    );
  });

  it('reads the latest game when someone else changed it meanwhile', async () => {
    const game = sampleAdminGame({ status: 'PUBLISHED' });
    api.updateGame.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'STALE_UPDATE',
        message: 'Someone else changed this game. Reload and try again.',
        requestId: 'req-9',
      }),
    );
    api.getGame.mockResolvedValue(game);
    const user = renderSection(game);
    await user.click(screen.getByRole('switch', { name: 'Featured' }));
    await waitFor(() => {
      expect(api.getGame).toHaveBeenCalledWith(game.id, expect.anything());
    });
    expect(messages('error')).toContain('Someone else changed this game. Reload and try again.');
  });
});
