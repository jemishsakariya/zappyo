import { screen, within } from '@testing-library/react';
import type { AdminGame, PublishCheck } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameEditorShell } from './game-editor-shell';
import { GameBuildsSummary } from './game-tab-summaries';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
}));
vi.mock('../api/games.api', () => api);

async function renderTab(game: AdminGame): Promise<HTMLElement> {
  api.getGame.mockResolvedValue(game);
  renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={game.id}>
        <GameBuildsSummary />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions: ['games.view'] },
  );
  return screen.findByRole('region', { name: 'Builds' });
}

/** The value next to a label of the summary. */
function valueOf(region: HTMLElement, label: string): string | null | undefined {
  return within(region).getByText(label).nextElementSibling?.textContent;
}

beforeEach(() => {
  memoryRouter.reset('/games/g/builds');
  api.getGame.mockReset();
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
});

describe('the Builds summary', () => {
  it('says there is no active build yet', async () => {
    const region = await renderTab(sampleAdminGame({ activeBuild: null }));
    expect(valueOf(region, 'Active build')).toBe('None yet');
  });

  it('names the active build’s version', async () => {
    const region = await renderTab(
      sampleAdminGame({
        activeBuild: {
          id: '01900000-0000-7000-8000-0000000000c1',
          versionNumber: 3,
          entryPoint: 'index.html',
          detectedGameType: 'PHASER',
          activatedAt: '2026-12-01T10:00:00.000Z',
        },
      }),
    );
    expect(valueOf(region, 'Active build')).toBe('Version 3');
  });
});
