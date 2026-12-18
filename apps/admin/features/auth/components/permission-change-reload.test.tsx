import { act, render, screen } from '@testing-library/react';
import type { AdminCurrentSession } from '@zappyo/validation';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { Can } from '@/components/permissions/can';
import { SessionProvider } from '@/components/providers/session-provider';
import { Toaster } from '@/components/feedback/toaster';
import { apiClient } from '@/services/api-client';
import { sampleSession } from '@/test/sample-session';

import { NO_LONGER_ALLOWED_MESSAGE, PermissionChangeReload } from './permission-change-reload';

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const MAY_EDIT = sampleSession({ permissions: ['games.view', 'games.edit'] });
const MAY_VIEW = sampleSession({ permissions: ['games.view'] });

/** The panel as the layout draws it: the session, a gated button, the reload and the toasts. */
function Panel({ session }: { session: AdminCurrentSession }): JSX.Element {
  return (
    <SessionProvider session={session}>
      <Can permission="games.edit">
        <button type="button">Save</button>
      </Can>
      <PermissionChangeReload />
      <Toaster />
    </SessionProvider>
  );
}

/** The API answers every call with this status and error code. */
function apiAnswers(status: number, code: string): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ error: { code, message: 'Plain message', requestId: 'req-1' } }),
          { status, headers: { 'content-type': 'application/json' } },
        ),
      ),
    ),
  );
}

async function refusedChange(method: 'PATCH' | 'DELETE' = 'PATCH'): Promise<void> {
  await act(async () => {
    await apiClient.sendWithoutData(method, '/games/1').catch(() => undefined);
  });
}

function noLongerAllowedToasts(): HTMLElement[] {
  return screen.queryAllByText(NO_LONGER_ALLOWED_MESSAGE);
}

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PermissionChangeReload', () => {
  it('tells a refused change once and loads the session again, so the gated button goes', async () => {
    const view = render(<Panel session={MAY_EDIT} />);
    router.refresh.mockImplementation(() => {
      // The layout reads the session again on the server and gives the provider the new one.
      view.rerender(<Panel session={MAY_VIEW} />);
    });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDefined();

    apiAnswers(403, 'FORBIDDEN');
    await refusedChange();

    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(noLongerAllowedToasts()).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toContain(NO_LONGER_ALLOWED_MESSAGE);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('shows one toast for several refusals at once, and reloads after each', async () => {
    render(<Panel session={MAY_EDIT} />);
    apiAnswers(403, 'FORBIDDEN');
    await act(async () => {
      await Promise.all([
        apiClient.sendWithoutData('DELETE', '/games/1').catch(() => undefined),
        apiClient.sendWithoutData('DELETE', '/games/2').catch(() => undefined),
      ]);
    });
    expect(noLongerAllowedToasts()).toHaveLength(1);
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it('leaves a refused read, a CSRF_FAILED and other errors to the screen', async () => {
    render(<Panel session={MAY_EDIT} />);

    apiAnswers(403, 'FORBIDDEN');
    await act(async () => {
      await apiClient.get('/games/1', z.unknown()).catch(() => undefined);
    });
    apiAnswers(403, 'CSRF_FAILED');
    await refusedChange();
    apiAnswers(409, 'STALE_UPDATE');
    await refusedChange();

    expect(router.refresh).not.toHaveBeenCalled();
    expect(noLongerAllowedToasts()).toHaveLength(0);
  });

  it('stops listening when the panel goes away', async () => {
    const view = render(<Panel session={MAY_EDIT} />);
    view.unmount();
    apiAnswers(403, 'FORBIDDEN');
    await refusedChange('DELETE');
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
