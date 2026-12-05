import { render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleSession } from '@/test/sample-session';

import { SessionProvider, useAdminSession } from './session-provider';

const { setCsrfToken } = vi.hoisted(() => ({ setCsrfToken: vi.fn() }));
vi.mock('@/services/api-client', () => ({ apiClient: { setCsrfToken } }));

const SESSION = sampleSession();

function WhoAmI(): JSX.Element {
  const session = useAdminSession();
  return <p>{`${session.admin.displayName}: ${session.permissions.join(', ')}`}</p>;
}

beforeEach(() => {
  setCsrfToken.mockReset();
});

describe('SessionProvider', () => {
  it('gives client components the session and the API client its CSRF token', () => {
    render(
      <SessionProvider session={SESSION}>
        <WhoAmI />
      </SessionProvider>,
    );
    expect(screen.getByText('Ada: games.view')).toBeDefined();
    expect(setCsrfToken).toHaveBeenCalledWith('csrf-1');
  });

  it('reloads a page the browser restored from its back-forward cache', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    render(
      <SessionProvider session={SESSION}>
        <WhoAmI />
      </SessionProvider>,
    );
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    expect(reload).not.toHaveBeenCalled();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('refuses to be used outside the panel', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<WhoAmI />)).toThrow('useAdminSession must be used inside');
  });
});
