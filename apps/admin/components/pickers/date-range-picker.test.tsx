import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUrlDateRange } from '@/hooks/use-url-date-range';
import { textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { DateRangePicker } from './date-range-picker';

vi.mock('next/navigation', () => import('@/test/memory-router'));

/** The picker and the range the report would ask for. */
function Report(): JSX.Element {
  const dates = useUrlDateRange();
  return (
    <>
      <DateRangePicker state={dates} />
      <p data-testid="asked">
        {dates.range.from} to {dates.range.to}
      </p>
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  memoryRouter.reset('/analytics?device=MOBILE');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the date-range picker', () => {
  it('opens on the last 30 days, and a preset writes its dates into the address', async () => {
    const user = userEvent.setup();
    render(<Report />);
    expect(textOf(screen.getByTestId('asked'))).toBe('2026-11-17 to 2026-12-16');
    const period = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Period' });
    expect(period.value).toBe('30');

    await user.selectOptions(period, '90');
    expect(memoryRouter.current()).toBe('/analytics?device=MOBILE&from=2026-09-18&to=2026-12-16');
    expect(textOf(screen.getByTestId('asked'))).toBe('2026-09-18 to 2026-12-16');
    expect(screen.getByLabelText<HTMLInputElement>('From').value).toBe('2026-09-18');

    await user.selectOptions(period, '7');
    expect(textOf(screen.getByTestId('asked'))).toBe('2026-12-10 to 2026-12-16');
  });

  it('reads custom dates from a link, and shows them as custom', () => {
    memoryRouter.reset('/analytics?from=2026-12-01&to=2026-12-05');
    render(<Report />);
    expect(textOf(screen.getByTestId('asked'))).toBe('2026-12-01 to 2026-12-05');
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Period' }).value).toBe(
      'custom',
    );
  });

  it('refuses more than 366 days and keeps the last good range', async () => {
    const user = userEvent.setup();
    render(<Report />);
    const from = screen.getByLabelText('From');
    await user.clear(from);
    expect(textOf(screen.getByText('Choose both dates.'))).toBe('Choose both dates.');
    await user.type(from, '2025-01-01');
    expect(screen.getByText('Choose at most 366 days.')).toBeDefined();
    expect(from.getAttribute('aria-invalid')).toBe('true');
    expect(textOf(screen.getByTestId('asked'))).toBe('2026-11-17 to 2026-12-16');
    expect(memoryRouter.replace).not.toHaveBeenCalled();
  });

  it('applies typed dates once they make a good range, as custom dates', async () => {
    const user = userEvent.setup();
    render(<Report />);
    const from = screen.getByLabelText('From');
    await user.clear(from);
    await user.type(from, '2026-12-02');
    expect(textOf(screen.getByTestId('asked'))).toBe('2026-12-02 to 2026-12-16');
    expect(memoryRouter.current()).toBe('/analytics?device=MOBILE&from=2026-12-02&to=2026-12-16');
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Period' }).value).toBe(
      'custom',
    );
  });

  it('follows the address when it changes from outside', () => {
    render(<Report />);
    act(() => {
      memoryRouter.push('/analytics?from=2026-12-03&to=2026-12-04');
    });
    expect(screen.getByLabelText<HTMLInputElement>('From').value).toBe('2026-12-03');
    expect(screen.getByLabelText<HTMLInputElement>('To').value).toBe('2026-12-04');
  });
});
