import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Checkbox } from './checkbox.js';
import { Radio } from './radio.js';
import { Select } from './select.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The element as a checkbox or radio input, or a failed test. */
function asInput(element: HTMLElement): HTMLInputElement {
  if (!(element instanceof HTMLInputElement)) {
    throw new Error('Not an input');
  }
  return element;
}

describe('Checkbox and Radio', () => {
  it('are real inputs in our look, and the label ticks them', async () => {
    render(
      <>
        <label>
          <Checkbox name="featured" className="mt-1" /> Featured
        </label>
        <label>
          <Radio name="size" value="big" /> Big
        </label>
      </>,
    );
    const box = asInput(screen.getByRole('checkbox', { name: 'Featured' }));
    const dot = asInput(screen.getByRole('radio', { name: 'Big' }));
    expect(box.className).toBe('choice-control choice-check mt-1');
    expect(dot.className).toBe('choice-control choice-dot');
    const user = userEvent.setup();
    await user.click(screen.getByText('Featured'));
    await user.click(screen.getByText('Big'));
    expect([box.checked, dot.checked]).toEqual([true, true]);
  });

  it('shows "some of them" and still gives the caller its ref', () => {
    const ref = createRef<HTMLInputElement>();
    const { rerender } = render(<Checkbox ref={ref} aria-label="All" indeterminate />);
    const box = asInput(screen.getByRole('checkbox', { name: 'All' }));
    expect(box.indeterminate).toBe(true);
    expect(ref.current).toBe(box);
    rerender(<Checkbox ref={ref} aria-label="All" indeterminate={false} />);
    expect(box.indeterminate).toBe(false);
  });
});

describe('Select in a dialog', () => {
  /** Presses Esc on the select and answers whether the document (a dialog) heard it. */
  function documentHearsEscape(select: HTMLElement, isOpen: boolean): boolean {
    const heard = vi.fn();
    document.addEventListener('keydown', heard, true);
    vi.spyOn(select, 'matches').mockImplementation((selector) => selector === ':open' && isOpen);
    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.removeEventListener('keydown', heard, true);
    return heard.mock.calls.length > 0;
  }

  const reason = (
    <Select aria-label="Reason">
      <option value="bug">Bug</option>
    </Select>
  );

  it('keeps Esc to itself only while its own list is open', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    render(reason);
    const select = screen.getByRole('combobox', { name: 'Reason' });
    expect(documentHearsEscape(select, true)).toBe(false);
    expect(documentHearsEscape(select, false)).toBe(true);
  });

  it('still guards the other selects after one has left the page', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const { rerender } = render(
      <>
        {reason}
        <Select key="gone" aria-label="Gone" />
      </>,
    );
    rerender(<>{reason}</>);
    expect(documentHearsEscape(screen.getByRole('combobox', { name: 'Reason' }), true)).toBe(false);
  });

  it('finds an option by its typed name, spaces included, and cycles through one letter', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    render(
      <Select aria-label="Game">
        <option>Choose</option>
        <option>Car games</option>
        <option>Car racing</option>
        <option disabled>Car wash</option>
      </Select>,
    );
    const select = screen.getByRole('combobox', { name: 'Game' });
    vi.spyOn(select, 'matches').mockReturnValue(true);
    const options = screen.getAllByRole('option');
    options.forEach((option) => {
      option.tabIndex = 0;
    });
    let time = 10_000;
    /** Types the keys into the open list, and answers which option has focus and what the browser may handle. */
    function type(keys: string): { focused: string | null | undefined; left: string[] } {
      time += 5000;
      const left: string[] = [];
      for (const key of keys) {
        time += 100;
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        Object.defineProperty(event, 'timeStamp', { value: time });
        const target = options.find((option) => option === document.activeElement) ?? select;
        if (target.dispatchEvent(event)) {
          left.push(key);
        }
      }
      return { focused: document.activeElement?.textContent, left };
    }
    options[0]?.focus();
    expect(type('car racing')).toEqual({ focused: 'Car racing', left: [] });
    expect(type('c').focused).toBe('Choose');
    expect(type('cc').focused).toBe('Car racing');
    // A space on its own still chooses: the browser gets it.
    expect(type(' ')).toEqual({ focused: 'Car racing', left: [' '] });
  });

  it('changes nothing in a browser that draws its own list', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    render(reason);
    const select = screen.getByRole('combobox', { name: 'Reason' });
    expect(documentHearsEscape(select, true)).toBe(true);
  });
});
