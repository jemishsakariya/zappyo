import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomePage from './page';

describe('HomePage (placeholder)', () => {
  it('renders the main landmark with the brand name', () => {
    render(<HomePage />);
    expect(screen.getByRole('main').textContent).toBe('Zappyo');
  });
});
