// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PlayerActionBar, type PlayerActionBarProps } from './player-action-bar';

afterEach(cleanup);

function renderBar(change: Partial<PlayerActionBarProps> = {}) {
  const props: PlayerActionBarProps = {
    title: 'Car Racing',
    iconUrl: null,
    canRestart: true,
    onRestart: vi.fn(),
    canFullscreen: true,
    isFullscreen: false,
    onToggleFullscreen: vi.fn(),
    ...change,
  };
  render(<PlayerActionBar {...props} />);
  return props;
}

describe('PlayerActionBar', () => {
  it('names the developer under the title, and leaves the line out when there is none', () => {
    renderBar({ developer: 'Pixel Forge' });
    expect(screen.getByText('by Pixel Forge')).toBeTruthy();
    cleanup();
    renderBar({ developer: '' });
    expect(screen.queryByText(/^by /)).toBeNull();
  });

  it('draws the extra actions (the favorite heart) before Restart', () => {
    renderBar({ actions: <button type="button">Add to favorites</button> });
    const names = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(names.slice(0, 2)).toEqual(['Add to favorites', 'Restart the game']);
  });

  it('labels Restart and Fullscreen as the prototype does, inside their spoken names (P3-FE-18)', () => {
    renderBar({});
    const restart = screen.getByRole('button', { name: 'Restart the game' });
    const fullscreen = screen.getByRole('button', { name: 'Play fullscreen' });
    expect(restart.textContent).toBe('Restart');
    expect(fullscreen.textContent).toBe('Fullscreen');
  });

  it('shows the game and calls the player for Restart and Fullscreen', async () => {
    const onRestart = vi.fn();
    const onToggleFullscreen = vi.fn();
    renderBar({ onRestart, onToggleFullscreen });

    expect(screen.getByText('Car Racing')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Restart the game' }));
    await userEvent.click(screen.getByRole('button', { name: 'Play fullscreen' }));

    expect(onRestart).toHaveBeenCalledOnce();
    expect(onToggleFullscreen).toHaveBeenCalledOnce();
  });

  it('offers Restart only while the game plays', async () => {
    const onRestart = vi.fn();
    renderBar({ canRestart: false, onRestart });
    const restart = screen.getByRole('button', { name: 'Restart the game' });

    expect(restart.hasAttribute('disabled')).toBe(true);
    await userEvent.click(restart);
    expect(onRestart).not.toHaveBeenCalled();
  });

  it('leaves Fullscreen out for a game that may not go fullscreen', () => {
    renderBar({ canFullscreen: false });
    expect(screen.queryByRole('button', { name: /fullscreen/ })).toBeNull();
  });

  it('says how to leave fullscreen while in it', () => {
    renderBar({ isFullscreen: true });
    const button = screen.getByRole('button', { name: 'Leave fullscreen' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the icon when the game has one, and its first letter when not', () => {
    renderBar({ iconUrl: 'https://assets.example.com/icon.webp' });
    expect(document.querySelector('img')?.getAttribute('src')).toBe(
      'https://assets.example.com/icon.webp',
    );
    cleanup();
    renderBar();
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('C')).toBeTruthy();
  });
});
