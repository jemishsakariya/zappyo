import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GridSkeleton } from './page-skeleton';

describe('GridSkeleton', () => {
  it('is a named busy region with the requested number of tiles', () => {
    const { container } = render(<GridSkeleton count={6} label="Loading games" />);
    expect(screen.getByRole('status', { name: 'Loading games' })).toBeDefined();
    expect(container.querySelectorAll('.aspect-4\\/3')).toHaveLength(6);
  });
});
