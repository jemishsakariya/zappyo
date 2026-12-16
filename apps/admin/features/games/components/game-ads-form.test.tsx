import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminGame,
  AdminGameAds,
  PermissionKey,
  PublishCheck,
  SaveGameAdsBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleGameAds } from '@/test/ads-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameAdvertisingTab } from './game-ads-form';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  getGameAds: vi.fn<(gameId: string) => Promise<AdminGameAds>>(),
  putGameAds: vi.fn<(gameId: string, body: SaveGameAdsBody) => Promise<AdminGameAds>>(),
}));
vi.mock('../api/games.api', () => api);

const GAME = sampleAdminGame();
const SAVED_AT = '2026-12-16T10:00:00.000Z';

function renderTab(permissions: readonly PermissionKey[]): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={GAME.id}>
        <GameAdvertisingTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME.id}/advertising`);
  api.getGame.mockReset().mockResolvedValue(GAME);
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
  api.getGameAds.mockReset().mockResolvedValue(sampleGameAds({ updatedAt: GAME.updatedAt }));
  api.putGameAds
    .mockReset()
    .mockImplementation((_gameId, body) =>
      Promise.resolve(sampleGameAds({ isAdsEnabled: body.isAdsEnabled, updatedAt: SAVED_AT })),
    );
});

const form = () => screen.getByRole('form', { name: 'Advertising' });

describe('the Advertising tab', () => {
  it('lets an Advertising Manager turn the game’s ads off', async () => {
    const user = renderTab(['games.view', 'ads.view', 'ads.manage']);
    await screen.findByRole('form', { name: 'Advertising' });
    await user.click(within(form()).getByRole('switch', { name: 'Show ads on this game' }));
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.putGameAds).toHaveBeenCalledWith(GAME.id, {
        isAdsEnabled: false,
        updatedAt: GAME.updatedAt,
      });
    });
  });

  it('saves with games.edit too', async () => {
    renderTab(['games.view', 'games.edit']);
    await screen.findByRole('form', { name: 'Advertising' });
    expect(within(form()).queryByRole('button', { name: 'Save' })).not.toBeNull();
  });

  it('shows the SDK capabilities read-only, with a link to the Game configuration tab', async () => {
    renderTab(['games.view', 'ads.manage']);
    const capabilities = await screen.findByTestId('ad-capabilities');
    expect(capabilities.textContent).toBe(
      'Ads between levels:The game asks for themAds that give a reward:The game does not ask for them',
    );
    expect(capabilities.querySelector('input')).toBeNull();
    expect(
      screen
        .getByRole('link', { name: /Change what the game asks for on the Game configuration tab/ })
        .getAttribute('href'),
    ).toBe(`/games/${GAME.id}/configuration`);
    // No per-game frequency override and no child-directed switch (decision 0027 point 11).
    expect(within(form()).getAllByRole('switch')).toHaveLength(1);
    expect(within(form()).queryByRole('spinbutton')).toBeNull();
  });

  it('points a game made for children to its age classification', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ ageClassification: 'CHILD_DIRECTED' }));
    renderTab(['games.view', 'ads.manage']);
    expect(await screen.findByText(/its ads are never personalised/)).toBeDefined();
    expect(
      screen
        .getByRole('link', { name: 'The age classification is on the Basic tab.' })
        .getAttribute('href'),
    ).toBe(`/games/${GAME.id}/basic`);
  });

  it('shows a viewer the switch read-only, without a Save', async () => {
    renderTab(['games.view', 'ads.view']);
    await screen.findByRole('form', { name: 'Advertising' });
    expect(within(form()).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(
      within(form())
        .getByRole('switch', { name: 'Show ads on this game' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });

  it('is read only, without a Save, for a game in the bin', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }));
    renderTab(['games.view', 'ads.manage']);
    await screen.findByRole('form', { name: 'Advertising' });
    expect(within(form()).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(
      within(form())
        .getByRole('switch', { name: 'Show ads on this game' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });
});
