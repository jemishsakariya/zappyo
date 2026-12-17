import { act, screen } from '@testing-library/react';
import type { FrameHosting } from '@zappyo/game-adapters';
import {
  DEFAULT_RUNTIME_CONFIG,
  type AdminBuild,
  type PreviewToken,
  type RuntimeConfig,
} from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { BUILD_GAME_ID, sampleAdminBuild } from '@/test/build-samples';
import { attributeOf } from '@/test/dom-text';
import { sampleAdminGame } from '@/test/game-samples';

import { BuildPreview } from './build-preview';

const api = vi.hoisted(() => ({
  getBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  createPreviewToken: vi.fn<(gameId: string, buildId: string) => Promise<PreviewToken>>(),
  listBuilds: vi.fn(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn(),
  cancelBuild: vi.fn(),
}));
vi.mock('../api/builds.api', () => api);

const navigation = vi.hoisted(() => ({ loadPage: vi.fn<(url: string) => void>() }));
vi.mock('@/lib/browser-navigation', () => navigation);

const GAME = sampleAdminGame();
const BUILD = sampleAdminBuild();
const RUNTIME: RuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG, updatedAt: null };
const HOSTING: FrameHosting = {
  gameDomain: 'play.zappyo.games',
  protocol: 'https',
  siteOrigin: 'https://admin.zappyo.games',
};
const NOW = Date.parse('2026-12-12T10:00:00.000Z');

function tokenOf(token: string, expiresAt: string): PreviewToken {
  return {
    url: `https://preview-${GAME.gameKey}.play.zappyo.games/${token}/${BUILD.id}/index.html`,
    expiresAt,
  };
}
const FIRST = tokenOf('first-token-abcdefgh', '2026-12-12T10:15:00.000Z');
const SECOND = tokenOf('second-token-abcdefgh', '2026-12-12T10:29:00.000Z');

function renderPreview(): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BuildPreview game={GAME} runtime={RUNTIME} buildId={BUILD.id} hosting={HOSTING} />,
    { permissions: ['games.view', 'games.preview'] },
  );
}

beforeEach(() => {
  api.getBuild.mockReset().mockResolvedValue(BUILD);
  api.createPreviewToken.mockReset().mockResolvedValue(FIRST);
  navigation.loadPage.mockReset();
  vi.stubGlobal('matchMedia', (query: string) =>
    Object.assign(new EventTarget(), { matches: query === '(any-pointer: fine)', media: query }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the build preview screen', () => {
  it('shows the frame as a loading shape until the build arrives (P8-AD-08)', async () => {
    api.getBuild.mockReturnValue(new Promise(() => undefined));
    renderPreview();
    const region = (await screen.findByText('Loading the build')).closest('[aria-busy]');
    expect(region?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(/…$/)).toBeNull();
    expect(api.createPreviewToken).not.toHaveBeenCalled();
  });

  it('says it is private and untrusted, and plays the build from its private address', async () => {
    const user = renderPreview();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Preview of version 1' }),
    ).toBeTruthy();
    expect(screen.getByText('Private preview')).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('treat it as untrusted');
    expect(attributeOf(screen.getByRole('link', { name: 'Build details' }), 'href')).toBe(
      `/games/${BUILD_GAME_ID}/builds/${BUILD.id}`,
    );
    await user.click(await screen.findByRole('button', { name: 'Play Car Racing' }));
    expect(attributeOf(document.querySelector('iframe'), 'src')).toBe(FIRST.url);
    expect(api.createPreviewToken).toHaveBeenCalledWith(BUILD_GAME_ID, BUILD.id);
  });

  it('asks for a new address a minute before the current one ends, and plays it next', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
    api.createPreviewToken.mockResolvedValueOnce(FIRST).mockResolvedValueOnce(SECOND);
    const user = renderPreview();
    await screen.findByRole('button', { name: 'Play Car Racing' });
    expect(api.createPreviewToken).toHaveBeenCalledOnce();

    await act(() => vi.advanceTimersByTimeAsync(13 * 60_000 + 50_000));
    expect(api.createPreviewToken).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(api.createPreviewToken).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Play Car Racing' }));
    expect(attributeOf(document.querySelector('iframe'), 'src')).toBe(SECOND.url);
  });

  it('keeps the game when an address cannot be renewed, and says until when it works', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
    api.createPreviewToken
      .mockResolvedValueOnce(FIRST)
      .mockRejectedValueOnce(
        new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x', requestId: null }),
      );
    renderPreview();
    await screen.findByRole('button', { name: 'Play Car Racing' });
    await act(() => vi.advanceTimersByTimeAsync(14 * 60_000 + 1_000));
    expect(await screen.findByText(/The private address could not be renewed\./)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play Car Racing' })).toBeTruthy();
  });

  it.each([
    ['a build on its way', { status: 'PROCESSING' as const }, 'Only a ready version'],
    ['a failed build', { status: 'FAILED' as const }, 'Only a ready version'],
    ['a build whose files were deleted', { filesDeletedAt: NOW_ISO() }, 'were deleted'],
    ['a ready build with no start file', { entryPoint: null }, 'has no start file'],
  ])('asks for no address for %s, and says why', async (_case, change, reason) => {
    api.getBuild.mockResolvedValue({ ...BUILD, ...change });
    renderPreview();
    expect((await screen.findByText(new RegExp(reason))).getAttribute('role')).toBe('status');
    expect(api.createPreviewToken).not.toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('shows a refused address with Try again', async () => {
    api.createPreviewToken.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'INVALID_STATE_TRANSITION',
        message: 'Not ready.',
        requestId: 'req-9',
      }),
    );
    const user = renderPreview();
    expect(await screen.findByText(/We could not load the preview address/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Play Car Racing' })).toBeTruthy();
    expect(api.createPreviewToken).toHaveBeenCalledTimes(2);
  });

  it('shows a build that cannot be read with Try again', async () => {
    api.getBuild.mockRejectedValueOnce(
      new ApiError({ status: 404, code: 'NOT_FOUND', message: 'No build.', requestId: 'req-8' }),
    );
    renderPreview();
    expect(await screen.findByText(/We could not load this build/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Preview' })).toBeTruthy();
    expect(api.createPreviewToken).not.toHaveBeenCalled();
  });

  it('loads itself again in full when reached by a client-side route change', async () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      navigationEntry(`${window.location.origin}/games/${BUILD_GAME_ID}/builds`),
    ]);
    renderPreview();
    expect(await screen.findByText('Opening the preview…')).toBeTruthy();
    expect(navigation.loadPage).toHaveBeenCalledWith(window.location.href);
    expect(screen.queryByRole('button', { name: 'Play Car Racing' })).toBeNull();
  });
});

function NOW_ISO(): string {
  return new Date(NOW).toISOString();
}

/** The browser's record of where it loaded the page. */
function navigationEntry(name: string): PerformanceEntry {
  return { name, entryType: 'navigation', startTime: 0, duration: 0, toJSON: () => ({ name }) };
}
