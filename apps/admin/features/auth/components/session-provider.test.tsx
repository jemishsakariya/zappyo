import { render, screen } from '@testing-library/react';
import type { AdminCurrentSession } from '@zappyo/validation';
import type { JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider, useAdminSession } from './session-provider';

const { setCsrfToken } = vi.hoisted(() => ({ setCsrfToken: vi.fn() }));
vi.mock('@/services/api-client', () => ({ apiClient: { setCsrfToken } }));

const SESSION: AdminCurrentSession = {
  admin: {
    id: '01937c6e-5b2a-7000-8000-000000000001',
    email: 'ada@zappyo.games',
    displayName: 'Ada',
  },
  state: 'ACTIVE',
  roles: [{ key: 'super-admin', name: 'Super Admin' }],
  permissions: ['games.view'],
  csrfToken: 'csrf-1',
  expiresAt: '2026-12-05T12:00:00.000Z',
};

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
