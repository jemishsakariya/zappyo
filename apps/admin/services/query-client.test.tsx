import { QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from './api-error';
import {
  clearServerState,
  createQueryClient,
  MAX_READ_RETRIES,
  readRetryDelay,
  shouldRetryRead,
} from './query-client';

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'x', requestId: 'r' });
}

function wrapperFor(queryClient: ReturnType<typeof createQueryClient>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('shouldRetryRead', () => {
  it('retries a read only when it may pass on its own', () => {
    expect(shouldRetryRead(0, apiError(0, 'NETWORK_ERROR'))).toBe(true);
    expect(shouldRetryRead(0, apiError(503, 'SERVICE_UNAVAILABLE'))).toBe(true);
    expect(shouldRetryRead(0, apiError(429, 'RATE_LIMITED'))).toBe(true);
    for (const [status, code] of [
      [401, 'UNAUTHENTICATED'],
      [403, 'FORBIDDEN'],
      [404, 'NOT_FOUND'],
      [400, 'VALIDATION_ERROR'],
    ] as const) {
      expect(shouldRetryRead(0, apiError(status, code))).toBe(false);
    }
    expect(shouldRetryRead(0, new Error('a bug'))).toBe(false);
  });

  it(`stops after ${String(MAX_READ_RETRIES)} retries, waiting longer each time`, () => {
    expect(shouldRetryRead(MAX_READ_RETRIES, apiError(500, 'INTERNAL_ERROR'))).toBe(false);
    expect([0, 1, 2, 3, 4].map(readRetryDelay)).toEqual([1000, 2000, 4000, 8000, 8000]);
  });
});

describe('createQueryClient', () => {
  it('loads data, serves it from the cache and refetches after invalidation', async () => {
    const queryClient = createQueryClient();
    const load = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second');
    const wrapper = wrapperFor(queryClient);
    const useThing = () => useQuery({ queryKey: ['things', 1], queryFn: load });

    const first = renderHook(useThing, { wrapper });
    await waitFor(() => {
      expect(first.result.current.data).toBe('first');
    });

    // A second screen asking for the same key gets the cached answer without a new request.
    const second = renderHook(useThing, { wrapper });
    expect(second.result.current.data).toBe('first');
    expect(load).toHaveBeenCalledTimes(1);

    await act(() => queryClient.invalidateQueries({ queryKey: ['things'] }));
    await waitFor(() => {
      expect(first.result.current.data).toBe('second');
    });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not retry a read that failed with 401', async () => {
    const queryClient = createQueryClient();
    const load = vi.fn().mockRejectedValue(apiError(401, 'UNAUTHENTICATED'));
    const { result } = renderHook(() => useQuery({ queryKey: ['me'], queryFn: load }), {
      wrapper: wrapperFor(queryClient),
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('never retries a write, even after a server error', async () => {
    const queryClient = createQueryClient();
    const save = vi.fn().mockRejectedValue(apiError(503, 'SERVICE_UNAVAILABLE'));
    const { result } = renderHook(() => useMutation({ mutationFn: save }), {
      wrapper: wrapperFor(queryClient),
    });
    await act(async () => {
      await result.current.mutateAsync(undefined).catch(() => undefined);
    });
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('clearServerState', () => {
  it('forgets every cached answer', async () => {
    const queryClient = createQueryClient();
    await queryClient.fetchQuery({ queryKey: ['admin-users'], queryFn: () => ['Ada'] });
    expect(queryClient.getQueryData(['admin-users'])).toEqual(['Ada']);

    clearServerState(queryClient);
    expect(queryClient.getQueryData(['admin-users'])).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
