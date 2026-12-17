import { render, screen } from '@testing-library/react';
import { useRef, type JSX } from 'react';
import { describe, expect, it } from 'vitest';

import { useFocusKeptIn } from './use-focus-kept-in';

/** A group whose buttons are `labels`, as a status card shows the actions a status allows. */
function Actions({ labels }: { labels: readonly string[] }): JSX.Element {
  const group = useRef<HTMLDivElement>(null);
  useFocusKeptIn(group, labels.join(' '));
  return (
    <>
      <input aria-label="Elsewhere" />
      <div ref={group} role="group" aria-label="Status actions">
        <button type="button" disabled>
          Preview
        </button>
        {labels.map((label) => (
          <button key={label} type="button">
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

describe('useFocusKeptIn', () => {
  it('moves focus to the first enabled button when the focused button is gone', () => {
    const { rerender } = render(<Actions labels={['Publish', 'Schedule']} />);
    screen.getByRole('button', { name: 'Publish' }).focus();
    rerender(<Actions labels={['Unpublish']} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Unpublish' }));
  });

  it('does not take focus on the first render', () => {
    render(<Actions labels={['Publish']} />);
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves focus where it is when something else has it', () => {
    const { rerender } = render(<Actions labels={['Publish']} />);
    const elsewhere = screen.getByRole('textbox', { name: 'Elsewhere' });
    elsewhere.focus();
    rerender(<Actions labels={['Unpublish']} />);
    expect(document.activeElement).toBe(elsewhere);
  });
});
