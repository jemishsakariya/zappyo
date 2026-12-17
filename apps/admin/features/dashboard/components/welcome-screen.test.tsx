import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { sampleSession } from '@/test/sample-session';

import { rolesSentence, WelcomeScreen } from './welcome-screen';

function shortcutLinks(): { name: string; href: string | null }[] {
  const list = screen.getByRole('region', { name: 'Where to go' });
  return within(list)
    .getAllByRole('link')
    .map((link) => ({
      name: within(link).getAllByText(/.+/)[0]?.textContent ?? '',
      href: link.getAttribute('href'),
    }));
}

describe('WelcomeScreen', () => {
  it('greets the admin by name and names their role', () => {
    render(<WelcomeScreen session={sampleSession({ permissions: ['dashboard.view'] })} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome, Ada' })).toBeDefined();
    expect(screen.getByText('Your role: Super Admin.')).toBeDefined();
  });

  it('shows a manager of admins the admin users and roles shortcuts', () => {
    render(
      <WelcomeScreen
        session={sampleSession({ permissions: ['dashboard.view', 'admin-users.manage'] })}
      />,
    );
    expect(shortcutLinks()).toEqual([
      { name: 'Admin users', href: '/system/admin-users' },
      { name: 'Roles', href: '/system/roles' },
      { name: 'My account', href: '/account' },
    ]);
  });

  it('shows an admin without those permissions only My account', () => {
    render(
      <WelcomeScreen
        session={sampleSession({
          roles: [{ key: 'reader', name: 'Reader' }],
          permissions: ['dashboard.view'],
        })}
      />,
    );
    expect(shortcutLinks()).toEqual([{ name: 'My account', href: '/account' }]);
    expect(screen.queryByRole('link', { name: /Admin users/ })).toBeNull();
  });

  it('shows an admin who may view games the Games shortcut', () => {
    render(
      <WelcomeScreen
        session={sampleSession({
          roles: [{ key: 'reader', name: 'Reader' }],
          permissions: ['dashboard.view', 'games.view'],
        })}
      />,
    );
    expect(shortcutLinks()).toEqual([
      { name: 'Games', href: '/games' },
      { name: 'Jobs', href: '/system/jobs' },
      { name: 'My account', href: '/account' },
    ]);
  });

  it('shows the numbers it is given under the greeting, before the shortcuts', () => {
    render(
      <WelcomeScreen
        session={sampleSession({ permissions: ['dashboard.view'] })}
        numbers={<p>The numbers</p>}
      />,
    );
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Welcome, Ada')).toBeLessThan(text.indexOf('The numbers'));
    expect(text.indexOf('The numbers')).toBeLessThan(text.indexOf('Where to go'));
  });

  it('shows no invented numbers', () => {
    render(<WelcomeScreen session={sampleSession({ permissions: ['admin-users.manage'] })} />);
    expect(document.body.textContent).not.toMatch(/\d/);
  });
});

describe('rolesSentence', () => {
  it('names one role, several roles, or says there is none', () => {
    expect(rolesSentence([{ name: 'Editor' }])).toBe('Your role: Editor.');
    expect(rolesSentence([{ name: 'Editor' }, { name: 'Support' }])).toBe(
      'Your roles: Editor, Support.',
    );
    expect(rolesSentence([])).toBe(
      'You have no role yet, so only My account is open to you. Ask a Super Admin for access.',
    );
  });
});
