import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { register } from '@/services/player-auth.service';

import { RegisterForm } from './register-form';

vi.mock('@/services/player-auth.service', () => ({ register: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
});

describe('RegisterForm', () => {
  it('checks every field with the shared rules before sending', async () => {
    const user = userEvent.setup();
    render(<RegisterForm />);
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Enter a name.')).toBeTruthy();
    expect(screen.getByText('Must be a valid email address.')).toBeTruthy();
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy();
    expect(register).not.toHaveBeenCalled();
  });

  it('shows the API’s one message for every email, and does not log in', async () => {
    const user = userEvent.setup();
    vi.mocked(register).mockResolvedValue('Check your inbox to confirm your email.');
    render(<RegisterForm />);
    await user.type(screen.getByLabelText('Name'), 'Ada');
    await user.type(screen.getByLabelText('Email'), 'ada@example.test');
    await user.type(screen.getByLabelText('Password'), 'a long password 7');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect((await screen.findByRole('status')).textContent).toBe(
      'Check your inbox to confirm your email.',
    );
    expect(register).toHaveBeenCalledWith({
      displayName: 'Ada',
      email: 'ada@example.test',
      password: 'a long password 7',
    });
    expect(screen.getByRole('link', { name: 'Go to log in' }).getAttribute('href')).toBe('/login');
  });
});
