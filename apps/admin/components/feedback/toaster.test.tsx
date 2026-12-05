import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';

import { MAX_TOASTS, TOAST_DURATION_MS, toast } from './toast-store';
import { Toaster } from './toaster';

const FAILED = new ApiError({
  status: 409,
  code: 'ALREADY_EXISTS',
  message: 'A category with this name already exists.',
  requestId: 'req-77',
});

afterEach(() => {
  vi.useRealTimers();
});

describe('toasts', () => {
  it('announces a success politely and removes it after five seconds', () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => {
      toast.success('Category saved');
    });
    expect(within(screen.getByRole('status')).getByText('Category saved')).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    });
    expect(screen.queryByText('Category saved')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Category saved')).toBeNull();
  });

  it('keeps an error until it is closed, with the request id under Details', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(<Toaster />);
    act(() => {
      toast.error(FAILED);
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('A category with this name already exists.');
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS * 3);
    });
    expect(alert.textContent).not.toContain('req-77');

    await user.click(within(alert).getByRole('button', { name: 'Details' }));
    expect(alert.textContent).toContain('Request id: req-77');
    await user.click(within(alert).getByRole('button', { name: 'Close' }));
    expect(alert.textContent).toBe('');
  });

  it('uses a safe sentence for an error that is not from the API, without Details', () => {
    render(<Toaster />);
    act(() => {
      toast.error(new Error('TypeError: x is undefined at line 3'), 'Could not copy.');
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Could not copy.');
    expect(within(alert).queryByRole('button', { name: 'Details' })).toBeNull();
  });

  it('runs Undo once and closes the toast', async () => {
    const undo = vi.fn();
    render(<Toaster />);
    act(() => {
      toast.success('Game moved to Trash', { action: { label: 'Undo', onAction: undo } });
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Game moved to Trash')).toBeNull();
  });

  it('shows at most three at once: a new one pushes out the oldest', () => {
    render(<Toaster />);
    act(() => {
      for (const name of ['One', 'Two', 'Three', 'Four']) {
        toast.success(`${name} saved`);
      }
    });
    expect(MAX_TOASTS).toBe(3);
    expect(screen.queryByText('One saved')).toBeNull();
    expect(screen.getByText('Four saved')).toBeDefined();
    expect(within(screen.getByRole('status')).getAllByText(/saved$/)).toHaveLength(3);
  });
});
