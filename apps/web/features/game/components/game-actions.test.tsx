import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@zappyo/ui';

import { GameActions } from './game-actions';

vi.mock('@/services/ratings.service', () => ({
  getRating: vi.fn(() => new Promise(() => undefined)),
  vote: vi.fn(),
  removeVote: vi.fn(),
}));

/** Whether each of the four buttons is on the page. */
function shownButtons(): Record<string, boolean> {
  const isShown = (name: string | RegExp): boolean =>
    screen.queryByRole('button', { name }) !== null;
  return {
    like: isShown(/^Like/),
    dislike: isShown(/^Dislike/),
    favorite: isShown('Add to favorites'),
    share: isShown(/share/i),
  };
}

describe('GameActions', () => {
  it('shows Like, Dislike, the heart and Share while every feature is on', () => {
    render(
      <ToastProvider>
        <GameActions slug="car-racing" gameId={null} title="Car Racing" />
      </ToastProvider>,
    );
    expect(shownButtons()).toEqual({ like: true, dislike: true, favorite: true, share: true });
  });

  it('leaves out the buttons of a feature an admin switched off (P7-FE-04)', () => {
    render(
      <ToastProvider>
        <GameActions
          slug="car-racing"
          gameId={null}
          title="Car Racing"
          showRatings={false}
          showFavorite={false}
        />
      </ToastProvider>,
    );
    expect(shownButtons()).toEqual({ like: false, dislike: false, favorite: false, share: true });
  });
});
