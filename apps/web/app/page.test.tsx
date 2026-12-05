import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomePage from './page';

describe('HomePage (placeholder)', () => {
  it('renders the main landmark with the brand name as the only h1', () => {
    render(<HomePage />);
    expect(screen.getByRole('main')).toBeDefined();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Zappyo');
  });
});
