import { cleanup, screen, within } from '@testing-library/react';
import type { AdminGame, PermissionKey, PublishCheck } from '@zappyo/validation';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { AppForm, TextField, useAppForm } from '@/components/form';
import { currentToasts, toast } from '@/components/feedback/toast-store';
import { BreadcrumbsProvider, PanelBreadcrumbs } from '@/components/layout/breadcrumbs';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameEditorShell, useGameEditor } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  restoreGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const GAME = sampleAdminGame();
const ALL_MISSING: PublishCheck = {
  isReady: false,
  missing: ['title', 'icon', 'activeBuild', 'supportedDevices'],
};

/** A tab's content: what the shell hands it, and a form to make changes in. */
function TabContent(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  const form = useAppForm(z.object({ title: z.string() }), { title: game.title });
  return (
    <AppForm
      form={form}
      label="Notes"
      onSave={() => Promise.resolve(undefined)}
      savedMessage="Saved"
    >
      <p>{canEdit ? 'Can edit' : 'Read only'}</p>
      <TextField<{ title: string }> name="title" label="Working title" />
    </AppForm>
  );
}

function renderShell(
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <PanelBreadcrumbs />
      <GameEditorShell gameId={GAME.id}>
        <TabContent />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
}

function tabBar(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Game sections' });
}

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'No.', requestId: 'req-7' });
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME.id}/builds`);
  api.getGame.mockReset();
  api.getPublishCheck.mockReset();
  api.restoreGame.mockReset();
  toast.clear();
  api.getGame.mockResolvedValue(GAME);
  api.getPublishCheck.mockResolvedValue({ isReady: true, missing: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the game editor shell', () => {
  it('shows the game, its address and status, the built tabs and the trail', async () => {
    renderShell();
    expect(await screen.findByRole('heading', { level: 1, name: 'Car Racing' })).toBeDefined();
    expect(api.getGame).toHaveBeenCalledWith(GAME.id, expect.anything());
    expect(screen.getByText('/games/car-racing')).toBeDefined();
    expect(screen.getByText('Draft')).toBeDefined();
    expect(screen.queryByText('Disabled')).toBeNull();
    // A draft is not on the website yet.
    expect(screen.queryByRole('link', { name: /View on site/ })).toBeNull();

    const links = within(tabBar()).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Basic',
      'Media',
      'Game configuration',
      'Content',
      'SEO',
      'Publication',
      'Builds',
      'Advertising',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/games/${GAME.id}/basic`,
      `/games/${GAME.id}/media`,
      `/games/${GAME.id}/configuration`,
      `/games/${GAME.id}/content`,
      `/games/${GAME.id}/seo`,
      `/games/${GAME.id}/publication`,
      `/games/${GAME.id}/builds`,
      `/games/${GAME.id}/advertising`,
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      'page',
      null,
    ]);

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Car Racing' }).getAttribute('href')).toBe(
      `/games/${GAME.id}/basic`,
    );
    expect(within(trail).getByText('Builds')).toBeDefined();
    expect(screen.getByText('Can edit')).toBeDefined();
    expect(screen.queryByText(/Edit games permission/)).toBeNull();
  });

  it('marks the tab that is open after a tab switch', async () => {
    memoryRouter.reset(`/games/${GAME.id}/configuration`);
    renderShell();
    const configuration = await within(
      await screen.findByRole('navigation', { name: 'Game sections' }),
    ).findByRole('link', { name: 'Game configuration' });
    expect(configuration.getAttribute('aria-current')).toBe('page');
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByText('Game configuration')).toBeDefined();
  });

  it('on a build’s page, links the trail back to the Builds tab', async () => {
    memoryRouter.reset(`/games/${GAME.id}/builds/build-7`);
    renderShell();
    const builds = await within(
      await screen.findByRole('navigation', { name: 'Game sections' }),
    ).findByRole('link', { name: 'Builds' });
    expect(builds.getAttribute('aria-current')).toBe('true');
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Car Racing' }).getAttribute('href')).toBe(
      `/games/${GAME.id}/basic`,
    );
    expect(within(trail).getByRole('link', { name: 'Builds' }).getAttribute('href')).toBe(
      `/games/${GAME.id}/builds`,
    );
    expect(within(trail).getByText('Build details').closest('a')).toBeNull();
  });

  it('on a build’s preview, calls the last crumb Preview', async () => {
    memoryRouter.reset(`/games/${GAME.id}/builds/build-7/preview`);
    renderShell();
    await screen.findByRole('heading', { level: 1, name: 'Car Racing' });
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Builds' }).getAttribute('href')).toBe(
      `/games/${GAME.id}/builds`,
    );
    expect(within(trail).getByText('Preview').closest('a')).toBeNull();
    expect(within(trail).queryByText('Build details')).toBeNull();
  });

  it('names only the game in the trail on an address without a tab', async () => {
    memoryRouter.reset(`/games/${GAME.id}`);
    renderShell();
    await screen.findByRole('heading', { level: 1, name: 'Car Racing' });
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByText('Car Racing').closest('a')).toBeNull();
    expect(within(tabBar()).queryByRole('link', { current: 'page' })).toBeNull();
  });

  it('puts a warning dot on the tabs that miss what publishing needs', async () => {
    api.getPublishCheck.mockResolvedValue(ALL_MISSING);
    renderShell();
    const builds = await within(
      await screen.findByRole('navigation', { name: 'Game sections' }),
    ).findByRole('link', {
      name: 'Builds (missing required information)',
    });
    expect(within(builds).getByTestId('missing-dot-builds')).toBeDefined();
    expect(
      within(tabBar()).getByRole('link', {
        name: 'Game configuration (missing required information)',
      }),
    ).toBeDefined();
    expect(
      within(tabBar()).getByRole('link', { name: 'Basic (missing required information)' }),
    ).toBeDefined();
    expect(
      within(tabBar()).getByRole('link', { name: 'Media (missing required information)' }),
    ).toBeDefined();
    expect(api.getPublishCheck).toHaveBeenCalledWith(GAME.id, expect.anything());
  });

  it('puts the dot for an external game’s checked address on Game configuration, not Builds', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ integrationMethod: 'EXTERNAL_URL' }));
    api.getPublishCheck.mockResolvedValue({ isReady: false, missing: ['activeBuild'] });
    renderShell();
    expect(
      await within(await screen.findByRole('navigation', { name: 'Game sections' })).findByRole(
        'link',
        {
          name: 'Game configuration (missing required information)',
        },
      ),
    ).toBeDefined();
    expect(within(tabBar()).getByRole('link', { name: 'Builds' })).toBeDefined();
  });

  it('shows no dot when nothing is missing or the checklist cannot be read', async () => {
    api.getPublishCheck.mockRejectedValue(apiError(500, 'INTERNAL_ERROR'));
    renderShell();
    await screen.findByRole('heading', { level: 1, name: 'Car Racing' });
    await vi.waitFor(() => {
      expect(api.getPublishCheck).toHaveBeenCalled();
    });
    expect(within(tabBar()).getByRole('link', { name: 'Builds' })).toBeDefined();
    expect(within(tabBar()).getByRole('link', { name: 'Game configuration' })).toBeDefined();
    expect(screen.queryByTestId(/missing-dot/)).toBeNull();
  });

  it('asks before a tab switch throws away unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = renderShell();
    const field = await screen.findByLabelText('Working title');
    // Unchanged: the switch asks nothing.
    const configuration = within(tabBar()).getByRole('link', { name: 'Game configuration' });
    configuration.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await user.click(configuration);
    expect(confirm).not.toHaveBeenCalled();

    await user.type(field, ' 2');
    await user.click(configuration);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('is read only, and says why, without games.edit', async () => {
    renderShell(['games.view']);
    expect(await screen.findByText('Read only')).toBeDefined();
    expect(
      screen.getByText(
        'You can look at this game but not change it: that needs the Edit games permission.',
      ),
    ).toBeDefined();
  });

  it('lets an SEO Manager change the SEO tab only (decision 0025 point 3)', async () => {
    memoryRouter.reset(`/games/${GAME.id}/seo`);
    renderShell(['games.view', 'seo.manage']);
    expect(await screen.findByText('Can edit')).toBeDefined();
    cleanup();

    memoryRouter.reset(`/games/${GAME.id}/basic`);
    renderShell(['games.view', 'seo.manage']);
    expect(await screen.findByText('Read only')).toBeDefined();
    expect(
      screen.getByText(
        'You can look at this game but not change it: that needs the Edit games permission.',
      ),
    ).toBeDefined();
    cleanup();

    memoryRouter.reset(`/games/${GAME.id}/seo`);
    renderShell(['games.view']);
    expect(
      await screen.findByText(
        'You can look at this game’s SEO fields but not change them: that needs the Edit games or the SEO permission.',
      ),
    ).toBeDefined();
  });

  it('lets an Advertising Manager change the Advertising tab only (P5-AD-07)', async () => {
    memoryRouter.reset(`/games/${GAME.id}/advertising`);
    renderShell(['games.view', 'ads.manage']);
    expect(await screen.findByText('Can edit')).toBeDefined();
    cleanup();

    memoryRouter.reset(`/games/${GAME.id}/basic`);
    renderShell(['games.view', 'ads.manage']);
    expect(await screen.findByText('Read only')).toBeDefined();
    cleanup();

    memoryRouter.reset(`/games/${GAME.id}/advertising`);
    renderShell(['games.view', 'ads.view']);
    expect(
      await screen.findByText(
        'You can look at this game’s ads but not change them: that needs the Edit games or the advertising permission.',
      ),
    ).toBeDefined();
  });

  it('is read only for a game in the bin, even with games.edit', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }));
    renderShell();
    expect(await screen.findByText('Read only')).toBeDefined();
    expect(
      screen.getByText('This game is in the bin, so it cannot be changed. Restore it first.'),
    ).toBeDefined();
  });

  it('offers Restore on a game in the bin with games.delete, and the editor opens up again', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }));
    api.restoreGame.mockResolvedValue(sampleAdminGame());
    const user = renderShell(['games.view', 'games.edit', 'games.delete']);
    await screen.findByText('Read only');
    await user.click(screen.getByRole('button', { name: 'Restore' }));

    expect(await screen.findByText('Can edit')).toBeDefined();
    expect(api.restoreGame).toHaveBeenCalledWith(GAME.id);
    expect(screen.queryByText(/is in the bin/u)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(
      currentToasts()
        .filter((item) => item.kind === 'success')
        .map((item) => item.message),
    ).toEqual(["'Car Racing' restored"]);
  });

  it('offers no Restore without games.delete, nor for a game that is not in the bin', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }));
    renderShell(['games.view', 'games.edit']);
    await screen.findByText('Read only');
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    cleanup();

    // Read only for want of games.edit, not because of the bin: nothing to restore.
    api.getGame.mockResolvedValue(sampleAdminGame());
    renderShell(['games.view', 'games.delete']);
    expect(
      await screen.findByText(
        'You can look at this game but not change it: that needs the Edit games permission.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
  });

  it('keeps the game in the bin and shows the reason when Restore is refused', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }));
    api.restoreGame.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'SLUG_TAKEN',
        message: 'Another game now uses this slug. Change that game’s slug first.',
        requestId: 'req-8',
      }),
    );
    const user = renderShell(['games.view', 'games.delete']);
    await screen.findByText('Read only');
    await user.click(screen.getByRole('button', { name: 'Restore' }));
    await vi.waitFor(() => {
      expect(currentToasts().find((item) => item.kind === 'error')?.message).toBe(
        'Another game now uses this slug. Change that game’s slug first.',
      );
    });
    expect(screen.getByText('Read only')).toBeDefined();
  });

  it('says a game made from a submission is not published, and links back to it (P6-AD-05)', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ sourceSubmissionId: 'submission-9' }));
    renderShell(['games.view', 'games.edit', 'submissions.view']);
    const banner = await screen.findByRole('note');
    expect(banner.textContent).toBe(
      'Created from a submission — not published.Open the submission',
    );
    expect(
      within(banner).getByRole('link', { name: 'Open the submission' }).getAttribute('href'),
    ).toBe('/submissions/submission-9');
  });

  it('tells a reviewer without games.edit that an editor finishes the draft', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ sourceSubmissionId: 'submission-9' }));
    renderShell(['games.view', 'games.create', 'submissions.view', 'submissions.review']);
    const banner = await screen.findByRole('note');
    expect(banner.textContent).toContain(
      'Created from a submission — not published. An editor with the permission to edit games finishes and publishes it.',
    );
    expect(await screen.findByText('Read only')).toBeDefined();
  });

  it('shows no submission link without submissions.view, and no banner for other games', async () => {
    api.getGame.mockResolvedValue(
      sampleAdminGame({ sourceSubmissionId: 'submission-9', status: 'PUBLISHED' }),
    );
    renderShell();
    const banner = await screen.findByRole('note');
    expect(banner.textContent).toBe('Created from a developer submission.');
    cleanup();
    api.getGame.mockResolvedValue(GAME);
    renderShell(['games.view', 'games.edit', 'submissions.view']);
    await screen.findByRole('heading', { level: 1, name: 'Car Racing' });
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('links to the game on the website only while it is published', async () => {
    api.getGame.mockResolvedValue(sampleAdminGame({ status: 'PUBLISHED', isDisabled: true }));
    renderShell();
    const view = await screen.findByRole('link', { name: 'View on site (opens in a new tab)' });
    expect(view.getAttribute('href')).toBe('https://site.example.test/games/car-racing');
    expect(view.getAttribute('target')).toBe('_blank');
    expect(view.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('Published')).toBeDefined();
    expect(screen.getByText('Disabled')).toBeDefined();
  });

  it('does not link to the website for a draft or a published game in the bin', async () => {
    api.getGame.mockResolvedValue(
      sampleAdminGame({ status: 'PUBLISHED', deletedAt: '2026-12-01T10:00:00.000Z' }),
    );
    renderShell();
    await screen.findByRole('heading', { level: 1, name: 'Car Racing' });
    expect(screen.queryByRole('link', { name: /View on site/ })).toBeNull();
  });

  it.each([
    ['missing', apiError(404, 'NOT_FOUND')],
    ['malformed', apiError(400, 'VALIDATION_ERROR')],
  ])('shows not-found for a %s game', async (_case, error) => {
    api.getGame.mockRejectedValue(error);
    renderShell();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This game does not exist' }),
    ).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Game sections' })).toBeNull();
    expect(screen.queryByText('Can edit')).toBeNull();
  });

  it('offers Try again when the game cannot be loaded', async () => {
    api.getGame.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
    const user = renderShell();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'We could not load this game' }),
    ).toBeDefined();
    expect(screen.getByText(/req-7/)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Car Racing' })).toBeDefined();
  });

  it('says it is loading until the game arrives', async () => {
    api.getGame.mockReturnValue(new Promise(() => undefined));
    renderShell();
    expect(await screen.findByText('Loading the game')).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Game sections' })).toBeNull();
  });
});

describe('useGameEditor', () => {
  it('refuses a tab outside the shell', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderInPanel(<TabContent />)).toThrow(
      'A game editor tab must be inside GameEditorShell.',
    );
  });
});
