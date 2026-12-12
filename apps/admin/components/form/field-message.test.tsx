import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FieldMessage, messageIdOf } from './field-message';

describe('the line under a field', () => {
  it('is the error when there is one, else the hint, else nothing', () => {
    expect(messageIdOf('tags', 'Words players search by.', 'Too many.')).toBe('tags-error');
    expect(messageIdOf('tags', 'Words players search by.', undefined)).toBe('tags-hint');
    expect(messageIdOf('tags', undefined, undefined)).toBeUndefined();
  });

  it('shows the error in place of the hint, with the id the field points at', () => {
    const { rerender, container } = render(
      <FieldMessage id="tags" error={undefined} hint="Words players search by." />,
    );
    expect(screen.getByText('Words players search by.').id).toBe('tags-hint');
    rerender(<FieldMessage id="tags" error="Too many." hint="Words players search by." />);
    expect(screen.getByText('Too many.').id).toBe('tags-error');
    expect(screen.queryByText('Words players search by.')).toBeNull();
    rerender(<FieldMessage id="tags" error={undefined} hint={undefined} />);
    expect(container.textContent).toBe('');
  });
});
