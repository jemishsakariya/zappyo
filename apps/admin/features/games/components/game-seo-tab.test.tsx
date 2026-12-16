import { screen, waitFor } from '@testing-library/react';
import type {
  AdminGame,
  AdminSeoMetadata,
  PermissionKey,
  PublishCheck,
  SaveSeoMetadataBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';
import { sampleSeoMetadata } from '@/test/seo-samples';

import { GameEditorShell } from './game-editor-shell';
import { GameSeoTab } from './game-seo-tab';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
}));
vi.mock('../api/games.api', () => api);

const seoApi = vi.hoisted(() => ({
  getSeoMetadata: vi.fn<(target: string, id: string) => Promise<AdminSeoMetadata>>(),
  saveSeoMetadata:
    vi.fn<(target: string, id: string, body: SaveSeoMetadataBody) => Promise<AdminSeoMetadata>>(),
}));
vi.mock('@/features/seo/api/seo.api', () => seoApi);

const GAME = sampleAdminGame();

function renderTab(permissions: readonly PermissionKey[]): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={GAME.id}>
        <GameSeoTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME.id}/seo`);
  api.getGame.mockReset().mockResolvedValue(GAME);
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
  seoApi.getSeoMetadata.mockReset().mockResolvedValue(sampleSeoMetadata({ entityId: GAME.id }));
  seoApi.saveSeoMetadata
    .mockReset()
    .mockResolvedValue(sampleSeoMetadata({ entityId: GAME.id, metaTitle: 'Race now' }));
});

describe('the SEO tab', () => {
  it('lets an SEO Manager save the game’s SEO fields', async () => {
    const user = renderTab(['games.view', 'seo.manage']);
    await user.type(await screen.findByLabelText('Meta title'), 'Race now');
    await user.click(screen.getByRole('button', { name: 'Save SEO' }));
    await waitFor(() => {
      expect(seoApi.saveSeoMetadata).toHaveBeenCalledWith(
        'game',
        GAME.id,
        expect.objectContaining({ metaTitle: 'Race now', updatedAt: null }),
      );
    });
  });

  it('saves with games.edit too', async () => {
    const user = renderTab(['games.view', 'games.edit']);
    await user.type(await screen.findByLabelText('Meta title'), 'Race now');
    expect(screen.getByRole('button', { name: 'Save SEO' })).toHaveProperty('disabled', false);
  });

  it('is read only for a game in the bin', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }));
    renderTab(['games.view', 'seo.manage']);
    expect((await screen.findByLabelText('Meta title')).hasAttribute('readonly')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save SEO' })).toBeNull();
  });

  it('reads nothing for an admin who may only look at games', async () => {
    renderTab(['games.view']);
    expect(
      await screen.findByText(
        'The SEO fields need the SEO permission or the right to edit this item.',
      ),
    ).toBeDefined();
    expect(seoApi.getSeoMetadata).not.toHaveBeenCalled();
  });
});
