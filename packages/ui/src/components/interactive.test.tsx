import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Button } from './button.js';
import { Dialog, DialogContent, DialogTrigger } from './dialog.js';
import { FaqItem } from './faq-item.js';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from './menu.js';
import { TOAST_DURATION_MS, ToastProvider, useToast } from './toast.js';

describe('FaqItem', () => {
  // Keyboard opening (Enter and Space on the summary) is browser behaviour that jsdom does not have; the
  // Playwright gallery test checks it in a real browser (tests/gallery.spec.ts).
  it('is a native details element whose summary opens and closes it', async () => {
    const user = userEvent.setup();
    render(<FaqItem question="Is it free?" answer="Yes, every game is free." />);
    const details = screen.getByRole('group');
    expect(details.tagName).toBe('DETAILS');
    expect(details.hasAttribute('open')).toBe(false);

    await user.click(screen.getByText('Is it free?'));
    expect(details.hasAttribute('open')).toBe(true);
    await user.click(screen.getByText('Is it free?'));
    expect(details.hasAttribute('open')).toBe(false);
  });

  it('can start open', () => {
    render(<FaqItem question="Q" answer="A" defaultOpen />);
    expect(screen.getByRole('group').hasAttribute('open')).toBe(true);
  });
});

describe('Dialog', () => {
  function Example(): React.JSX.Element {
    return (
      <>
        <Dialog>
          <DialogTrigger asChild>
            <Button>Report a problem</Button>
          </DialogTrigger>
          <DialogContent title="Report a problem" description="Tell us what went wrong.">
            <input aria-label="Details" />
            <Button>Send</Button>
          </DialogContent>
        </Dialog>
        <button type="button">Outside</button>
      </>
    );
  }

  it('moves focus inside, keeps it there, and closes on Esc', async () => {
    const user = userEvent.setup();
    render(<Example />);
    const trigger = screen.getByRole('button', { name: 'Report a problem' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Report a problem' });
    expect(dialog.getAttribute('aria-describedby')).not.toBeNull();
    expect(dialog.contains(document.activeElement)).toBe(true);

    for (let step = 0; step < 6; step += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('can leave out the Close button for a dialog that must be answered', () => {
    render(
      <Dialog open>
        <DialogContent title="Sign in again" showClose={false}>
          <Button>Sign in</Button>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Sign in again' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });
});

describe('Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function CopyButton(): React.JSX.Element {
    const { showToast } = useToast();
    return <Button onClick={() => showToast('Link copied')}>Share</Button>;
  }

  it('is announced politely and goes away after a few seconds', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <CopyButton />
      </ToastProvider>,
    );
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');

    act(() => {
      screen.getByRole('button', { name: 'Share' }).click();
    });
    expect(region.textContent).toBe('Link copied');

    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS);
    });
    expect(region.textContent).toBe('');
  });

  it('refuses to work outside a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<CopyButton />)).toThrow('useToast must be used inside a ToastProvider.');
  });
});

describe('Menu', () => {
  it('opens from its button, moves with the arrow keys, runs an item and returns focus', async () => {
    const user = userEvent.setup();
    const signOut = vi.fn();
    render(
      <Menu>
        <MenuTrigger asChild>
          <Button>Ada</Button>
        </MenuTrigger>
        <MenuContent>
          <MenuLabel>Ada · Super Admin</MenuLabel>
          <MenuItem asChild>
            <a href="/account">My account</a>
          </MenuItem>
          <MenuItem onSelect={signOut}>Sign out</MenuItem>
        </MenuContent>
      </Menu>,
    );
    const trigger = screen.getByRole('button', { name: 'Ada' });
    await user.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu.textContent).toContain('Ada · Super Admin');
    expect(screen.getByRole('menuitem', { name: 'My account' }).getAttribute('href')).toBe(
      '/account',
    );

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Sign out' }));
    await user.keyboard('{Enter}');
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
