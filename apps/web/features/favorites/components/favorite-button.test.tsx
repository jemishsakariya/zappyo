import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { FAVORITES_LIMIT, FAVORITES_STORAGE_KEY } from '../lib/favorites-storage';
import { FavoriteButton } from './favorite-button';
import { FavoriteMarker } from './favorite-marker';
import { FavoritesCount } from './favorites-count';

afterEach(() => {
  window.localStorage.clear();
});

function stored(): unknown {
  return JSON.parse(window.localStorage.getItem(FAVORITES_STORAGE_KEY) ?? 'null');
}

describe('FavoriteButton', () => {
  it('changes aria-pressed and its label, and updates the count and the card mark at once', async () => {
    const user = userEvent.setup();
    render(
      <>
        <FavoriteButton slug="block-drop" />
        <FavoritesCount />
        <FavoriteMarker slug="block-drop" />
      </>,
    );

    const button = screen.getByRole('button', { name: 'Add to favorites' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('favorites-count').textContent).toBe('');
    expect(screen.queryByRole('img', { name: 'In your favorites' })).toBeNull();

    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Remove from favorites');
    expect(screen.getByTestId('favorites-count').textContent).toBe('1 saved');
    expect(screen.getByRole('img', { name: 'In your favorites' })).toBeDefined();
    expect(stored()).toEqual(['block-drop']);

    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Add to favorites');
    expect(screen.getByTestId('favorites-count').textContent).toBe('');
    expect(stored()).toEqual([]);
  });

  it('reads what is already saved, and follows a change made in another tab', () => {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(['block-drop', 'car-race']));
    render(
      <>
        <FavoriteButton slug="block-drop" />
        <FavoritesCount />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Remove from favorites' })).toBeDefined();
    expect(screen.getByTestId('favorites-count').textContent).toBe('2 saved');

    act(() => {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(['car-race']));
      window.dispatchEvent(new StorageEvent('storage', { key: FAVORITES_STORAGE_KEY }));
    });
    expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeDefined();
    expect(screen.getByTestId('favorites-count').textContent).toBe('1 saved');
  });

  it('is disabled with a clear label when the list is full', () => {
    const full = Array.from({ length: FAVORITES_LIMIT }, (_, index) => `game-${String(index)}`);
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(full));
    render(
      <>
        <FavoriteButton slug="block-drop" />
        <FavoriteButton slug="game-3" />
      </>,
    );
    const addButton = screen.getByRole('button', {
      name: 'Favorites are full: remove a game first',
    });
    expect(addButton.hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Remove from favorites' }).hasAttribute('disabled'),
    ).toBe(false);
  });

  it('shows no favorites and does not throw when the stored list is corrupted', () => {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, '{broken');
    render(<FavoriteButton slug="block-drop" />);
    expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeDefined();
  });
});
