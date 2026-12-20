import { cleanup, screen, waitFor, within } from '@testing-library/react';
import {
  DEFAULT_RUNTIME_CONFIG,
  type AdminGame,
  type ExternalCheckFailure,
  type ExternalSource,
  type PermissionKey,
  type PublishCheck,
  type PutExternalSourceBody,
  type PutRuntimeConfigBody,
  type RuntimeConfig,
  type UpdateGameBody,
} from '@zappyo/validation';
import type { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { gameKeys } from '../api/games.queries';
import { checkLinesOf, refusedAddressAsFieldError } from './external-url-check';
import { GameConfigurationTab, setupValuesOf } from './game-configuration-form';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  updateGame: vi.fn<(gameId: string, body: UpdateGameBody) => Promise<AdminGame>>(),
  getRuntimeConfig: vi.fn<(gameId: string) => Promise<RuntimeConfig>>(),
  putRuntimeConfig: vi.fn<(gameId: string, body: PutRuntimeConfigBody) => Promise<RuntimeConfig>>(),
  putExternalSource:
    vi.fn<(gameId: string, body: PutExternalSourceBody) => Promise<ExternalSource>>(),
}));
vi.mock('../api/games.api', () => api);

const GAME_ID = '01900000-0000-7000-8000-0000000000b1';
const LOADED_AT = '2026-12-01T10:00:00.000Z';
const SAVED_AT = '2026-12-02T10:00:00.000Z';

const HOSTED = sampleAdminGame({
  id: GAME_ID,
  updatedAt: LOADED_AT,
  integrationMethod: 'ZIP_UPLOAD',
  gameType: 'PHASER',
  supportedDevices: ['DESKTOP'],
  activeBuild: {
    id: '01900000-0000-7000-8000-0000000000c1',
    versionNumber: 3,
    entryPoint: 'game/index.html',
    detectedGameType: 'PHASER',
    activatedAt: '2026-11-30T10:00:00.000Z',
  },
});

const EXTERNAL = sampleAdminGame({
  id: GAME_ID,
  updatedAt: LOADED_AT,
  integrationMethod: 'EXTERNAL_URL',
  gameType: null,
  externalUrl: 'https://games.example/old',
  externalCheckStatus: 'VALID',
  externalCheckReason: null,
  externalCheckedAt: '2026-11-30T09:15:00.000Z',
});

const DEFAULTS: RuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG, updatedAt: null };

function apiError(status: number, code: ApiError['code'], details?: unknown): ApiError {
  return new ApiError({ status, code, message: 'Refused.', requestId: 'req-9', details });
}

function renderTab(
  game: AdminGame,
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit'],
  client: QueryClient = createQueryClient(),
): ReturnType<typeof renderInPanel> {
  api.getGame.mockResolvedValue(game);
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={GAME_ID}>
        <GameConfigurationTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions, client },
  );
}

function formNamed(name: string): HTMLElement {
  return screen.getByRole('form', { name });
}

function saveIn(name: string): HTMLElement {
  return within(formNamed(name)).getByRole('button', { name: 'Save' });
}

/** The answer to a game save: the game with the body's fields and a new version. */
function savedGame(game: AdminGame, body: UpdateGameBody): AdminGame {
  const detected = game.activeBuild?.detectedGameType ?? null;
  return {
    ...game,
    ...(body.integrationMethod === undefined ? {} : { integrationMethod: body.integrationMethod }),
    ...(body.supportedDevices === undefined ? {} : { supportedDevices: body.supportedDevices }),
    ...(body.gameType === undefined ? {} : { gameType: body.gameType ?? detected }),
    updatedAt: SAVED_AT,
  };
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME_ID}/configuration`);
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.getPublishCheck.mockResolvedValue({ isReady: false, missing: ['orientation'] });
  api.getRuntimeConfig.mockResolvedValue(DEFAULTS);
  api.updateGame.mockImplementation((_gameId, body) => Promise.resolve(savedGame(HOSTED, body)));
  api.putRuntimeConfig.mockImplementation((_gameId, body) => {
    const { updatedAt: _loaded, ...config } = body;
    return Promise.resolve({ ...config, updatedAt: SAVED_AT });
  });
  toast.clear();
});

describe('the game setup', () => {
  it('shows an uploaded game’s method, devices, active version and engine', async () => {
    renderTab(HOSTED);
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    expect(within(setup).getByRole('radio', { name: /ZIP upload/ })).toHaveProperty(
      'checked',
      true,
    );
    expect(within(setup).getByRole('checkbox', { name: 'Desktop' })).toHaveProperty(
      'checked',
      true,
    );
    expect(within(setup).getByText('Version 3')).toBeDefined();
    expect(within(setup).getByText('game/index.html')).toBeDefined();
    expect(within(setup).getByText(/upload a new version/)).toBeDefined();
    const engine = within(setup).getByRole('combobox', { name: 'Engine' });
    expect(engine).toHaveProperty('value', '');
    expect(within(engine).getByRole('option', { selected: true }).textContent).toBe(
      'The engine found in the version (Phaser)',
    );
    expect(within(engine).queryByRole('option', { name: 'External URL' })).toBeNull();
  });

  it('saves the devices and an engine, which comes back chosen after a reload', async () => {
    const client = createQueryClient();
    const user = renderTab(HOSTED, undefined, client);
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    await user.click(within(setup).getByRole('checkbox', { name: 'Phone' }));
    await user.selectOptions(within(setup).getByRole('combobox', { name: 'Engine' }), 'GODOT');
    await user.click(saveIn('Game setup'));
    expect(await screen.findByText('Game setup saved')).toBeDefined();
    expect(api.updateGame).toHaveBeenCalledWith(GAME_ID, {
      integrationMethod: 'ZIP_UPLOAD',
      supportedDevices: ['DESKTOP', 'PHONE'],
      gameType: 'GODOT',
      updatedAt: LOADED_AT,
    });
    expect(client.getQueryData<AdminGame>(gameKeys.detail(GAME_ID))?.gameType).toBe('GODOT');

    // Back to the engine found: sent as no choice, from the version the save made.
    await user.selectOptions(within(setup).getByRole('combobox', { name: 'Engine' }), '');
    await user.click(saveIn('Game setup'));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(2);
    });
    expect(api.updateGame.mock.lastCall?.[1]).toMatchObject({
      gameType: null,
      updatedAt: SAVED_AT,
    });
  });

  it('shows a chosen engine as chosen when the tab opens', async () => {
    renderTab({ ...HOSTED, gameType: 'GODOT' });
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    expect(within(setup).getByRole('combobox', { name: 'Engine' })).toHaveProperty(
      'value',
      'GODOT',
    );
    expect(setupValuesOf({ ...HOSTED, gameType: 'GODOT' }).gameType).toBe('GODOT');
    expect(setupValuesOf(HOSTED).gameType).toBeNull();
  });

  it('has no engine to choose without an active version, and sends none', async () => {
    const user = renderTab({ ...HOSTED, activeBuild: null, gameType: null });
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    expect(within(setup).getByText(/No version is active yet/)).toBeDefined();
    expect(
      within(setup).getByRole('link', { name: 'upload on the Builds tab' }).getAttribute('href'),
    ).toBe(`/games/${GAME_ID}/builds`);
    expect(within(setup).queryByRole('combobox', { name: 'Engine' })).toBeNull();
    await user.click(within(setup).getByRole('checkbox', { name: 'Tablet' }));
    await user.click(saveIn('Game setup'));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(1);
    });
    expect(api.updateGame.mock.lastCall?.[1]).not.toHaveProperty('gameType');
  });

  it('sends no engine for an external game, even one that kept a version', async () => {
    const user = renderTab({ ...EXTERNAL, activeBuild: HOSTED.activeBuild, gameType: 'PHASER' });
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    expect(within(setup).queryByRole('combobox', { name: 'Engine' })).toBeNull();
    await user.click(within(setup).getByRole('checkbox', { name: 'Tablet' }));
    await user.click(saveIn('Game setup'));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(1);
    });
    expect(api.updateGame.mock.lastCall?.[1]).not.toHaveProperty('gameType');
  });

  it('opens the stale dialog, and saves from the latest version after the reload', async () => {
    api.updateGame.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE'));
    const client = createQueryClient();
    client.setQueryDefaults(gameKeys.all, { staleTime: 60_000 });
    const user = renderTab(HOSTED, undefined, client);
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    await user.click(within(setup).getByRole('checkbox', { name: 'Phone' }));
    await user.click(saveIn('Game setup'));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Supported devices:')).toBeDefined();
    const LATEST_AT = '2026-12-08T10:00:00.000Z';
    api.getGame.mockResolvedValue({
      ...HOSTED,
      supportedDevices: ['DESKTOP', 'TABLET'],
      updatedAt: LATEST_AT,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(within(setup).getByRole('checkbox', { name: 'Tablet' })).toHaveProperty(
        'checked',
        true,
      );
    });
    await user.click(within(setup).getByRole('checkbox', { name: 'Phone' }));
    await user.click(saveIn('Game setup'));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(2);
    });
    expect(api.updateGame.mock.lastCall?.[1]).toMatchObject({
      supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
      updatedAt: LATEST_AT,
    });
  });

  it('keeps how a published or scheduled game is added', async () => {
    for (const status of ['PUBLISHED', 'SCHEDULED'] as const) {
      renderTab({ ...HOSTED, status });
      const setup = await screen.findByRole('form', { name: 'Game setup' });
      for (const radio of within(setup).getAllByRole('radio')) {
        expect(radio, status).toHaveProperty('disabled', true);
      }
      expect(within(setup).getByText(/keeps how it is added/)).toBeDefined();
      expect(within(setup).getByRole('checkbox', { name: 'Phone' })).toHaveProperty(
        'disabled',
        false,
      );
      cleanup();
    }
    renderTab(HOSTED);
    const setup = await screen.findByRole('form', { name: 'Game setup' });
    expect(within(setup).getByRole('radio', { name: /External URL/ })).toHaveProperty(
      'disabled',
      false,
    );
  });
});

describe('the player settings', () => {
  it('saves the defaults once, from no version, and the orientation dot goes', async () => {
    const client = createQueryClient();
    const user = renderTab(HOSTED, undefined, client);
    const player = await screen.findByRole('form', { name: 'Player settings' });
    expect(within(player).getByText(/These are the defaults/)).toBeDefined();
    expect(
      await screen.findByRole('link', {
        name: 'Game configuration (missing required information)',
      }),
    ).toBeDefined();
    api.getPublishCheck.mockResolvedValue({ isReady: true, missing: [] });

    await user.selectOptions(
      within(player).getByRole('combobox', { name: 'Orientation' }),
      'LANDSCAPE',
    );
    await user.click(within(player).getByRole('checkbox', { name: 'Microphone' }));
    await user.click(within(player).getByRole('checkbox', { name: 'Save progress' }));
    await user.type(
      within(player).getByRole('textbox', { name: 'Servers the game may contact' }),
      'API.example.com{Enter}scores.example.com',
    );
    await user.type(within(player).getByRole('textbox', { name: 'Start parameters' }), 'level=2');
    await user.click(saveIn('Player settings'));
    expect(await screen.findByText('Player settings saved')).toBeDefined();
    expect(api.putRuntimeConfig).toHaveBeenCalledWith(GAME_ID, {
      ...DEFAULT_RUNTIME_CONFIG,
      orientation: 'LANDSCAPE',
      iframePermissions: ['MICROPHONE'],
      sdkCapabilities: ['PROGRESS'],
      networkAllowlist: ['api.example.com', 'scores.example.com'],
      runtimeParameters: { level: '2' },
      updatedAt: null,
    });
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /Game configuration \(missing/ })).toBeNull();
    });
    expect(within(player).getByText('How the game fits the screen.')).toBeDefined();
    expect(client.getQueryData<RuntimeConfig>(gameKeys.runtimeConfig(GAME_ID))?.updatedAt).toBe(
      SAVED_AT,
    );

    // The next save sends the version the first one made.
    await user.click(within(player).getByRole('checkbox', { name: 'Fullscreen allowed' }));
    await user.click(saveIn('Player settings'));
    await waitFor(() => {
      expect(api.putRuntimeConfig).toHaveBeenCalledTimes(2);
    });
    expect(api.putRuntimeConfig.mock.lastCall?.[1]).toMatchObject({
      isFullscreenAllowed: false,
      updatedAt: SAVED_AT,
    });
  });

  it('says that cross-origin isolation turns off ads and other embeds around the game (P8-AD-15)', async () => {
    renderTab(HOSTED);
    const player = await screen.findByRole('form', { name: 'Player settings' });
    const isolation = within(player).getByRole('checkbox', { name: 'Cross-origin isolation' });
    const hintId = isolation.getAttribute('aria-describedby') ?? '';
    const hint = hintId
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    expect(hint).toContain('Only for games that need shared memory');
    expect(hint).toContain(
      "While it is on, the game's page on the website shows no ads and no other embeds around the game.",
    );
  });

  it('refuses a wrong aspect ratio, a host with https:// and a loading time out of range', async () => {
    const user = renderTab(HOSTED);
    const player = await screen.findByRole('form', { name: 'Player settings' });
    const ratio = within(player).getByRole('textbox', { name: /Aspect ratio/ });
    await user.clear(ratio);
    await user.type(ratio, '16/9');
    const hosts = within(player).getByRole('textbox', { name: 'Image servers' });
    await user.type(hosts, 'https://img.example.com');
    const timeout = within(player).getByRole('spinbutton', { name: /Loading time limit/ });
    await user.clear(timeout);
    await user.type(timeout, '900');
    await user.click(saveIn('Player settings'));
    expect(await within(player).findByText('Use width:height, for example 16:9.')).toBeDefined();
    expect(
      within(player).getByText(
        'Line 1: use a host name such as cdn.example.com, without https:// or a path.',
      ),
    ).toBeDefined();
    expect(within(player).getByText('Use at most 600 seconds.')).toBeDefined();
    expect(api.putRuntimeConfig).not.toHaveBeenCalled();
  });

  it('shows saved settings, and opens the stale dialog when they changed meanwhile', async () => {
    const saved: RuntimeConfig = {
      ...DEFAULT_RUNTIME_CONFIG,
      aspectRatio: '9:16',
      orientation: 'PORTRAIT',
      runtimeParameters: { mode: 'easy' },
      extraHeaders: { imageSources: [], mediaSources: ['cdn.example.com'], fontSources: [] },
      updatedAt: '2026-12-05T10:00:00.000Z',
    };
    api.getRuntimeConfig.mockResolvedValue(saved);
    api.putRuntimeConfig.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE'));
    const client = createQueryClient();
    client.setQueryDefaults(gameKeys.all, { staleTime: 60_000 });
    const user = renderTab(HOSTED, undefined, client);
    const player = await screen.findByRole('form', { name: 'Player settings' });
    expect(within(player).getByRole('textbox', { name: /Aspect ratio/ })).toHaveProperty(
      'value',
      '9:16',
    );
    expect(
      within(player).getByRole('textbox', {
        name: 'Sound and video servers',
      }),
    ).toHaveProperty('value', 'cdn.example.com');
    expect(within(player).queryByText(/These are the defaults/)).toBeNull();

    await user.click(within(player).getByRole('checkbox', { name: 'Camera' }));
    await user.click(saveIn('Player settings'));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Browser features:')).toBeDefined();
    expect(api.putRuntimeConfig.mock.lastCall?.[1].updatedAt).toBe('2026-12-05T10:00:00.000Z');

    api.getRuntimeConfig.mockResolvedValue({
      ...saved,
      aspectRatio: '4:3',
      updatedAt: '2026-12-06T10:00:00.000Z',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(within(player).getByRole('textbox', { name: /Aspect ratio/ })).toHaveProperty(
        'value',
        '4:3',
      );
    });
    await user.click(within(player).getByRole('checkbox', { name: 'Camera' }));
    await user.click(saveIn('Player settings'));
    await waitFor(() => {
      expect(api.putRuntimeConfig).toHaveBeenCalledTimes(2);
    });
    expect(api.putRuntimeConfig.mock.lastCall?.[1]).toMatchObject({
      aspectRatio: '4:3',
      iframePermissions: ['CAMERA'],
      updatedAt: '2026-12-06T10:00:00.000Z',
    });
  });

  it('says when the settings could not be loaded, and tries again', async () => {
    api.getRuntimeConfig.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
    const user = renderTab(HOSTED);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/We could not load the player settings/)).toBeDefined();
    await user.click(retry);
    expect(await screen.findByRole('form', { name: 'Player settings' })).toBeDefined();
  });
});

describe('an external game’s address', () => {
  function statusOf(failure: ExternalCheckFailure | null): ExternalSource['externalCheckStatus'] {
    if (failure === null) return 'VALID';
    return failure === 'UNREACHABLE' ? 'UNREACHABLE' : 'INVALID';
  }

  function sourceOf(
    externalUrl: string,
    failure: ExternalCheckFailure | null,
    reason: string | null = null,
  ): ExternalSource {
    return {
      externalUrl,
      externalCheckStatus: statusOf(failure),
      externalCheckReason: reason,
      externalCheckedAt: SAVED_AT,
      failure,
      updatedAt: SAVED_AT,
    };
  }

  it('shows the saved address and its last check, and no engine', async () => {
    renderTab(EXTERNAL);
    const address = await screen.findByRole('form', { name: 'Game address' });
    expect(within(address).getByRole('textbox', { name: /Game address/ })).toHaveProperty(
      'value',
      'https://games.example/old',
    );
    expect(within(address).getByText(/Last check: Passed, 30 Nov 2026/)).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Game files' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Engine' })).toBeNull();
    // Only an address that could not be reached is offered another check.
    expect(within(address).queryByRole('button', { name: 'Check again' })).toBeNull();
  });

  it('says how many daily checks in a row the address failed (P6-AD-10)', async () => {
    renderTab({
      ...EXTERNAL,
      externalCheckStatus: 'UNREACHABLE',
      externalCheckReason: 'We could not reach this address.',
      externalCheckFailures: 3,
    });
    const address = await screen.findByRole('form', { name: 'Game address' });
    expect(within(address).getByText('The daily check has failed 3 days in a row.')).toBeDefined();
  });

  it('says an address was never checked, and offers no Check again after a refusal', async () => {
    renderTab({
      ...EXTERNAL,
      externalUrl: null,
      externalCheckStatus: null,
      externalCheckedAt: null,
    });
    const address = await screen.findByRole('form', { name: 'Game address' });
    expect(within(address).getByText('Not checked yet.')).toBeDefined();
    expect(within(address).queryByText(/Last check/)).toBeNull();
    cleanup();

    renderTab({
      ...EXTERNAL,
      externalCheckStatus: 'INVALID',
      externalCheckReason: 'The page answered 404 instead of 200.',
    });
    const refused = await screen.findByRole('form', { name: 'Game address' });
    expect(within(refused).getByText(/Last check: Refused/)).toBeDefined();
    expect(within(refused).getByText('The page answered 404 instead of 200.')).toBeDefined();
    expect(within(refused).queryByRole('button', { name: 'Check again' })).toBeNull();
  });

  it('checks from the version a setup save made, and loads the game again after a check', async () => {
    api.updateGame.mockImplementation((_gameId, body) =>
      Promise.resolve(savedGame(EXTERNAL, body)),
    );
    api.putExternalSource.mockResolvedValue(sourceOf('https://games.example/new', null));
    const user = renderTab(EXTERNAL);
    await user.click(
      within(await screen.findByRole('form', { name: 'Game setup' })).getByRole('checkbox', {
        name: 'Phone',
      }),
    );
    await user.click(saveIn('Game setup'));
    expect(await screen.findByText('Game setup saved')).toBeDefined();

    const address = formNamed('Game address');
    const field = within(address).getByRole('textbox', { name: /Game address/ });
    await user.clear(field);
    await user.type(field, 'https://games.example/new');
    const loads = api.getGame.mock.calls.length;
    await user.click(within(address).getByRole('button', { name: 'Check URL' }));
    expect(await screen.findByText('Address checked and saved')).toBeDefined();
    expect(api.putExternalSource).toHaveBeenCalledWith(GAME_ID, {
      externalUrl: 'https://games.example/new',
      updatedAt: SAVED_AT,
    });
    // The saved check and the game's version are read again.
    await waitFor(() => {
      expect(api.getGame.mock.calls.length).toBeGreaterThan(loads);
    });
  });

  it('checks a new address, shows a line per check, and a later setup save is not stale', async () => {
    api.putExternalSource.mockResolvedValue(sourceOf('https://games.example/new', null));
    api.updateGame.mockImplementation((_gameId, body) =>
      Promise.resolve(savedGame(EXTERNAL, body)),
    );
    const user = renderTab(EXTERNAL);
    const address = await screen.findByRole('form', { name: 'Game address' });
    const field = within(address).getByRole('textbox', { name: /Game address/ });
    await user.clear(field);
    await user.type(field, 'https://games.example/new');
    await user.click(within(address).getByRole('button', { name: 'Check URL' }));
    expect(await screen.findByText('Address checked and saved')).toBeDefined();
    expect(api.putExternalSource).toHaveBeenCalledWith(GAME_ID, {
      externalUrl: 'https://games.example/new',
      updatedAt: LOADED_AT,
    });
    const checks = within(address).getByRole('list', { name: 'Address checks' });
    expect(
      within(checks)
        .getAllByRole('listitem')
        .map((line) => line.textContent),
    ).toEqual([
      'Uses HTTPS: passed',
      'The domain is on the allowed list: passed',
      'The page answers: passed',
      'The page allows being embedded: passed',
    ]);
    expect(within(address).getByText('This game can be embedded.')).toBeDefined();

    // The address moved the game's version: the setup form saves from it.
    await user.click(within(formNamed('Game setup')).getByRole('checkbox', { name: 'Phone' }));
    await user.click(saveIn('Game setup'));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(1);
    });
    expect(api.updateGame.mock.lastCall?.[1].updatedAt).toBe(SAVED_AT);
  });

  it.each([
    ['NOT_HTTPS', null, 'Uses HTTPS', 'The address must start with https://.'],
    [
      'DOMAIN_NOT_ALLOWED',
      null,
      'The domain is on the allowed list',
      'This domain is not on the allowed list.',
    ],
    [
      'PRIVATE_ADDRESS',
      null,
      'The domain is on the allowed list',
      'This address points to a private network and cannot be used.',
    ],
    ['UNREACHABLE', null, 'The page answers', 'We could not reach this address.'],
    ['TOO_MANY_REDIRECTS', null, 'The page answers', 'This address redirects too many times.'],
    [
      'BAD_STATUS',
      'The page answered 404 instead of 200.',
      'The page answers',
      'The page answered 404 instead of 200.',
    ],
    ['NOT_HTML', null, 'The page answers', 'This address does not lead to a web page.'],
    [
      'EMBEDDING_REFUSED',
      null,
      'The page allows being embedded',
      'This site does not allow its games to be embedded. Ask the owner for an embeddable link.',
    ],
  ] as const)('%s shows its line and message', async (failure, reason, label, message) => {
    api.putExternalSource.mockResolvedValue(sourceOf('https://games.example/new', failure, reason));
    const user = renderTab(EXTERNAL);
    const address = await screen.findByRole('form', { name: 'Game address' });
    const field = within(address).getByRole('textbox', { name: /Game address/ });
    await user.clear(field);
    await user.type(field, 'https://games.example/new');
    await user.click(within(address).getByRole('button', { name: 'Check URL' }));
    const checks = await within(address).findByRole('list', { name: 'Address checks' });
    const line = within(checks).getByText(`${label}: failed`).closest('li');
    expect(line?.textContent).toContain(message);
    expect(within(address).queryByText('This game can be embedded.')).toBeNull();
  });

  it('links a refused domain to the trusted domains, only for an admin who may change them', async () => {
    api.putExternalSource.mockResolvedValue(
      sourceOf('https://other.example/play', 'DOMAIN_NOT_ALLOWED'),
    );
    const check = async (permissions: Parameters<typeof renderTab>[1]) => {
      const user = renderTab(EXTERNAL, permissions);
      const address = await screen.findByRole('form', { name: 'Game address' });
      const field = within(address).getByRole('textbox', { name: /Game address/ });
      await user.clear(field);
      await user.type(field, 'https://other.example/play');
      await user.click(within(address).getByRole('button', { name: 'Check URL' }));
      await within(address).findByRole('list', { name: 'Address checks' });
      return address;
    };
    const manager = await check(['games.view', 'games.edit', 'settings.manage']);
    expect(
      within(manager)
        .getByRole('link', { name: 'Add it to the trusted domains' })
        .getAttribute('href'),
    ).toBe('/system/settings/games');
    cleanup();

    const editor = await check(['games.view', 'games.edit']);
    expect(
      within(editor).queryByRole('link', { name: 'Add it to the trusted domains' }),
    ).toBeNull();
    cleanup();

    // Another failure gets no link, whoever checks.
    api.putExternalSource.mockResolvedValue(sourceOf('https://other.example/play', 'NOT_HTML'));
    const other = await check(['games.view', 'games.edit', 'settings.manage']);
    expect(within(other).queryByRole('link', { name: 'Add it to the trusted domains' })).toBeNull();
  });

  it('offers Check again for an address that could not be reached', async () => {
    api.putExternalSource.mockResolvedValue(sourceOf('https://games.example/old', null));
    const user = renderTab({
      ...EXTERNAL,
      externalCheckStatus: 'UNREACHABLE',
      externalCheckReason: 'We could not reach this address.',
    });
    const address = await screen.findByRole('form', { name: 'Game address' });
    expect(within(address).getByText('We could not reach this address.')).toBeDefined();
    await user.click(within(address).getByRole('button', { name: 'Check again' }));
    await waitFor(() => {
      expect(api.putExternalSource).toHaveBeenCalledWith(GAME_ID, {
        externalUrl: 'https://games.example/old',
        updatedAt: LOADED_AT,
      });
    });
  });

  it('says a published game keeps its address when the new one fails', async () => {
    api.putExternalSource.mockRejectedValue(
      apiError(422, 'EXTERNAL_URL_INVALID', {
        externalCheckStatus: 'INVALID',
        failure: 'EMBEDDING_REFUSED',
      }),
    );
    const user = renderTab({ ...EXTERNAL, status: 'PUBLISHED' });
    const address = await screen.findByRole('form', { name: 'Game address' });
    const field = within(address).getByRole('textbox', { name: /Game address/ });
    await user.clear(field);
    await user.type(field, 'https://games.example/new');
    await user.click(within(address).getByRole('button', { name: 'Check URL' }));
    expect(
      await within(address).findByText(
        'The game keeps its current address, because the new one failed: This site does not allow its games to be embedded. Ask the owner for an embeddable link.',
      ),
    ).toBeDefined();
  });

  it('opens the stale dialog when the game changed meanwhile', async () => {
    api.putExternalSource.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE'));
    const user = renderTab(EXTERNAL);
    const address = await screen.findByRole('form', { name: 'Game address' });
    const field = within(address).getByRole('textbox', { name: /Game address/ });
    await user.clear(field);
    await user.type(field, 'https://games.example/new');
    await user.click(within(address).getByRole('button', { name: 'Check URL' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Game address:')).toBeDefined();
    api.getGame.mockResolvedValue({
      ...EXTERNAL,
      externalUrl: 'https://games.example/theirs',
      updatedAt: '2026-12-07T10:00:00.000Z',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(within(address).getByRole('textbox', { name: /Game address/ })).toHaveProperty(
        'value',
        'https://games.example/theirs',
      );
    });
    api.putExternalSource.mockResolvedValue(sourceOf('https://games.example/mine', null));
    const reloaded = within(address).getByRole('textbox', { name: /Game address/ });
    await user.clear(reloaded);
    await user.type(reloaded, 'https://games.example/mine');
    await user.click(within(address).getByRole('button', { name: 'Check URL' }));
    await waitFor(() => {
      expect(api.putExternalSource).toHaveBeenCalledTimes(2);
    });
    expect(api.putExternalSource.mock.lastCall?.[1].updatedAt).toBe('2026-12-07T10:00:00.000Z');
  });
});

describe('without games.edit', () => {
  it('shows every part read only, with no Save or Check URL', async () => {
    renderTab({ ...EXTERNAL, externalCheckStatus: 'UNREACHABLE' }, ['games.view']);
    await screen.findByRole('form', { name: 'Player settings' });
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check URL' })).toBeNull();
    for (const box of screen.getAllByRole('checkbox')) {
      expect(box).toHaveProperty('disabled', true);
    }
    expect(screen.getByRole('textbox', { name: /Game address/ })).toHaveProperty('readOnly', true);
  });
});

describe('the check lines', () => {
  it('pass before the failed check and are not checked after it', () => {
    expect(checkLinesOf('DOMAIN_NOT_ALLOWED', null).map((line) => line.result)).toEqual([
      'passed',
      'failed',
      'not checked',
      'not checked',
    ]);
    expect(checkLinesOf(null, null).every((line) => line.result === 'passed')).toBe(true);
  });

  it('leaves other errors as they are', () => {
    const other = apiError(409, 'STALE_UPDATE');
    expect(refusedAddressAsFieldError(other)).toBe(other);
    // Without readable details the API's own message is the reason.
    const bare = refusedAddressAsFieldError(apiError(422, 'EXTERNAL_URL_INVALID'));
    expect(bare).toBeInstanceOf(ApiError);
    expect(bare).toHaveProperty('details', [
      {
        path: 'body.externalUrl',
        message: 'The game keeps its current address, because the new one failed: Refused.',
      },
    ]);
  });
});
