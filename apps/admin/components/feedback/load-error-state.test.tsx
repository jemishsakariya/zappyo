import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';

import { LoadErrorState } from './load-error-state';
import { FormSkeleton, LoadingRegion, TableSkeleton } from './skeletons';

function apiError(code: ApiError['code'], requestId: string | null): ApiError {
  return new ApiError({ status: 500, code, message: 'internal words', requestId });
}

describe('LoadErrorState', () => {
  it('says what failed, offers Try again and shows the request id', async () => {
    const retry = vi.fn();
    render(
      <LoadErrorState
        subject="the games"
        error={apiError('INTERNAL_ERROR', 'req-9')}
        onRetry={retry}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(screen.getByRole('heading', { name: 'We could not load the games' })).toBeDefined();
    expect(alert.textContent).toContain('Request id: req-9');
    expect(alert.textContent).not.toContain('internal words');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('gives advice for a network failure and has no request id line without one', () => {
    render(
      <LoadErrorState
        subject="this role"
        error={apiError('NETWORK_ERROR', null)}
        onRetry={vi.fn()}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Check your connection, then try again.');
    expect(alert.textContent).not.toContain('Request id');
  });
});

describe('skeletons', () => {
  it('are hidden from screen readers, which hear what is loading instead', () => {
    const { container } = render(
      <LoadingRegion label="Loading the games">
        <TableSkeleton rows={2} columns={3} />
        <FormSkeleton fields={2} />
      </LoadingRegion>,
    );
    expect(screen.getByRole('status').textContent).toBe('Loading the games');
    expect(container.firstElementChild?.getAttribute('aria-busy')).toBe('true');
    const blocks = container.querySelectorAll('.animate-pulse, [class*="animate-pulse"]');
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block.getAttribute('aria-hidden')).toBe('true');
    }
  });
});
