import { screen, within } from '@testing-library/react';
import type { AdminGame, PublishCheck } from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameEditorShell } from './game-editor-shell';
import { GameBuildsSummary, GameConfigurationSummary } from './game-tab-summaries';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
}));
vi.mock('../api/games.api', () => api);

async function renderTab(game: AdminGame, tab: () => JSX.Element): Promise<HTMLElement> {
  api.getGame.mockResolvedValue(game);
  const Tab = tab;
  renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={game.id}>
        <Tab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions: ['games.view'] },
  );
  return screen.findByRole('region', {
    name: tab === GameBuildsSummary ? 'Builds' : 'Game configuration',
  });
}

/** The value next to a label of the summary. */
function valueOf(region: HTMLElement, label: string): string | null | undefined {
  return within(region).getByText(label).nextElementSibling?.textContent;
}

beforeEach(() => {
  memoryRouter.reset('/games/g/configuration');
  api.getGame.mockReset();
  api.getPublishCheck.mockReset().mockResolvedValue({ isReady: true, missing: [] });
});

describe('the Game configuration summary', () => {
  it('shows how a new hosted game is added, with what is not set yet', async () => {
    const region = await renderTab(
      sampleAdminGame({ gameType: null, supportedDevices: [] }),
      GameConfigurationSummary,
    );
    expect(valueOf(region, 'How the game is added')).toBe('ZIP upload');
    expect(valueOf(region, 'Engine')).toBe('Not set');
    expect(valueOf(region, 'Supported devices')).toBe('Not set');
    expect(within(region).queryByText('Game address')).toBeNull();
  });

  it('shows the engine and the devices once known', async () => {
    const region = await renderTab(
      sampleAdminGame({
        integrationMethod: 'CUSTOM',
        gameType: 'UNITY_WEBGL',
        supportedDevices: ['DESKTOP', 'PHONE'],
      }),
      GameConfigurationSummary,
    );
    expect(valueOf(region, 'How the game is added')).toBe('Custom configuration');
    expect(valueOf(region, 'Engine')).toBe('Unity WebGL');
    expect(valueOf(region, 'Supported devices')).toBe('Desktop, Phone');
  });

  it('shows an external game’s address and the result of its check', async () => {
    const region = await renderTab(
      sampleAdminGame({
        integrationMethod: 'EXTERNAL_URL',
        externalUrl: 'https://games.example.test/racer/',
        externalCheckStatus: 'INVALID',
        externalCheckReason: 'The site does not allow framing.',
      }),
      GameConfigurationSummary,
    );
    expect(valueOf(region, 'How the game is added')).toBe('External URL');
    expect(valueOf(region, 'Game address')).toBe('https://games.example.test/racer/');
    expect(valueOf(region, 'Address check')).toBe('RefusedThe site does not allow framing.');
  });

  it('says when an external game has no address or no check yet', async () => {
    const region = await renderTab(
      sampleAdminGame({
        integrationMethod: 'EXTERNAL_URL',
        externalUrl: null,
        externalCheckStatus: null,
        externalCheckReason: null,
      }),
      GameConfigurationSummary,
    );
    expect(valueOf(region, 'Game address')).toBe('Not set');
    expect(valueOf(region, 'Address check')).toBe('Not checked yet');
  });
});

describe('the Builds summary', () => {
  it('says there is no active build yet', async () => {
    const region = await renderTab(sampleAdminGame({ activeBuild: null }), GameBuildsSummary);
    expect(valueOf(region, 'Active build')).toBe('None yet');
  });

  it('names the active build’s version', async () => {
    const region = await renderTab(
      sampleAdminGame({
        activeBuild: {
          id: '01900000-0000-7000-8000-0000000000c1',
          versionNumber: 3,
          entryPoint: 'index.html',
          activatedAt: '2026-12-01T10:00:00.000Z',
        },
      }),
      GameBuildsSummary,
    );
    expect(valueOf(region, 'Active build')).toBe('Version 3');
  });
});
