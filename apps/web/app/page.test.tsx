import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getPublicSettings } from '@/services/settings.service';

import HomePage from './page';

vi.mock('@/services/settings.service', () => ({ getPublicSettings: vi.fn() }));

describe('HomePage (placeholder)', () => {
  it('shows a coming-soon block with the site name from the settings as the only h1', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue({
      siteName: 'Zappyo',
      tagline: 'Free games in your browser',
      defaultTheme: 'dark',
      branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
      maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
      trustedExternalDomains: [],
      registrationOpen: false,
    });
    render(await HomePage());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Zappyo');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Coming soon')).toBeDefined();
    expect(screen.getByText('Free games in your browser')).toBeDefined();
  });
});
