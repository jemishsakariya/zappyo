import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';

import { SignOutButton } from './sign-out-button';

const { sendWithoutData, setCsrfToken, loadPage } = vi.hoisted(() => ({
  sendWithoutData: vi.fn(),
  setCsrfToken: vi.fn(),
  loadPage: vi.fn(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: { sendWithoutData, setCsrfToken } }));
vi.mock('@/lib/browser-navigation', () => ({ loadPage }));

function renderButton(): ReturnType<typeof createQueryClient> {
  const queryClient = createQueryClient();
  queryClient.setQueryData(['auth', 'sessions'], { data: ['secret panel data'] });
  render(
    <QueryClientProvider client={queryClient}>
      <SignOutButton />
    </QueryClientProvider>,
  );
  return queryClient;
}

beforeEach(() => {
  sendWithoutData.mockReset().mockResolvedValue(undefined);
  setCsrfToken.mockReset();
  loadPage.mockReset();
});

describe('SignOutButton', () => {
  it('ends the session, empties the cache, forgets the CSRF token and loads /login', async () => {
    const queryClient = renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(loadPage).toHaveBeenCalledWith('/login');
    });
    expect(sendWithoutData).toHaveBeenCalledWith('POST', '/auth/logout');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(setCsrfToken).toHaveBeenCalledWith(null);
  });

  it('still signs out here when the session had already ended on the server', async () => {
    sendWithoutData.mockRejectedValue(
      new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' }),
    );
    const queryClient = renderButton();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(loadPage).toHaveBeenCalledWith('/login');
    });
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
