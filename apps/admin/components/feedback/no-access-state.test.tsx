import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import NoAccessPage from '@/app/(panel)/no-access/page';

describe('the /no-access screen', () => {
  it('says the page is closed, who to ask, and links to the dashboard', () => {
    render(<NoAccessPage />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'You do not have access to this page' }),
    ).toBeDefined();
    expect(screen.getByText('Ask a Super Admin if you need it.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Go to the dashboard' }).getAttribute('href')).toBe(
      '/',
    );
  });
});
