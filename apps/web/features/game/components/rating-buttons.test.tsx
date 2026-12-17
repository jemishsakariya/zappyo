import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { GameRating } from '@zappyo/validation';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@zappyo/ui';

import { ApiForbiddenError, ApiRateLimitedError, ApiServerError } from '@/services/api-errors';
import { getRating, removeVote, vote } from '@/services/ratings.service';

import { RatingButtons } from './rating-buttons';

vi.mock('@/services/ratings.service', () => ({
  getRating: vi.fn(),
  vote: vi.fn(),
  removeVote: vi.fn(),
}));

const getRatingMock = vi.mocked(getRating);
const voteMock = vi.mocked(vote);
const removeVoteMock = vi.mocked(removeVote);

const SUMMARY = { likes: 1200, dislikes: 300, likePercent: 80 };

function errorFields(status: number) {
  return {
    status,
    code: null,
    message: 'Refused.',
    requestId: null,
    details: null,
    retryAfterSeconds: null,
  };
}

/** A promise the test settles by hand, to look at the buttons while the API is still answering. */
function pending<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function renderButtons(rating: GameRating) {
  getRatingMock.mockResolvedValue(rating);
  render(
    <ToastProvider>
      <RatingButtons slug="block-drop" />
    </ToastProvider>,
  );
  const like = screen.getByRole('button', { name: /^Like/ });
  await waitFor(() => {
    expect(like.hasAttribute('disabled')).toBe(false);
  });
  return { like, dislike: screen.getByRole('button', { name: 'Dislike' }) };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('RatingButtons', () => {
  it('waits for the visitor’s own vote before the buttons work, then shows it as pressed', async () => {
    const { like, dislike } = await renderButtons({ myVote: 1, summary: SUMMARY });
    expect(getRatingMock).toHaveBeenCalledWith('block-drop', expect.any(AbortSignal));
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.getAttribute('aria-label')).toBe('Like, 1,200 likes');
    expect(like.textContent).toBe('1.2K');
    expect(dislike.getAttribute('aria-pressed')).toBe('false');
  });

  it('shows no count while the API keeps the summary back', async () => {
    const { like } = await renderButtons({ myVote: null, summary: null });
    expect(like.getAttribute('aria-label')).toBe('Like');
    expect(like.textContent).toBe('');
  });

  it('shows a vote at once, then takes the API’s answer', async () => {
    const user = userEvent.setup();
    const { like, dislike } = await renderButtons({ myVote: null, summary: SUMMARY });
    const answer = pending<GameRating>();
    voteMock.mockReturnValue(answer.promise);

    await user.click(like);
    expect(voteMock).toHaveBeenCalledWith('block-drop', 1);
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.textContent).toBe('1.2K');
    expect(like.getAttribute('aria-label')).toBe('Like, 1,201 likes');
    expect(like.hasAttribute('disabled')).toBe(true);

    answer.resolve({ myVote: 1, summary: { likes: 1250, dislikes: 300, likePercent: 81 } });
    await waitFor(() => {
      expect(like.getAttribute('aria-label')).toBe('Like, 1,250 likes');
    });
    expect(dislike.hasAttribute('disabled')).toBe(false);
  });

  it('switches to a dislike, and takes the vote back when the pressed button is clicked again', async () => {
    const user = userEvent.setup();
    const { like, dislike } = await renderButtons({ myVote: 1, summary: SUMMARY });
    voteMock.mockResolvedValue({ myVote: -1, summary: SUMMARY });
    await user.click(dislike);
    expect(voteMock).toHaveBeenCalledWith('block-drop', -1);
    await waitFor(() => {
      expect(dislike.getAttribute('aria-pressed')).toBe('true');
    });
    expect(like.getAttribute('aria-pressed')).toBe('false');

    removeVoteMock.mockResolvedValue({ myVote: null, summary: SUMMARY });
    await user.click(dislike);
    expect(removeVoteMock).toHaveBeenCalledWith('block-drop');
    await waitFor(() => {
      expect(dislike.getAttribute('aria-pressed')).toBe('false');
    });
  });

  it('puts the earlier vote back and says so when the API refuses the vote', async () => {
    const user = userEvent.setup();
    const { like, dislike } = await renderButtons({ myVote: -1, summary: SUMMARY });
    voteMock.mockRejectedValue(new ApiServerError(errorFields(500)));

    await user.click(like);
    await screen.findByText('Your vote was not saved. Try again.');
    expect(like.getAttribute('aria-pressed')).toBe('false');
    expect(dislike.getAttribute('aria-pressed')).toBe('true');
    expect(like.getAttribute('aria-label')).toBe('Like, 1,200 likes');
  });

  it('asks the visitor to slow down when votes are rate limited', async () => {
    const user = userEvent.setup();
    const { like } = await renderButtons({ myVote: null, summary: null });
    voteMock.mockRejectedValue(new ApiRateLimitedError(errorFields(429)));

    await user.click(like);
    await screen.findByText('You are voting too fast. Wait a minute and try again.');
    expect(like.getAttribute('aria-pressed')).toBe('false');
  });

  it('still lets the visitor vote when the vote could not be read', async () => {
    getRatingMock.mockRejectedValue(new ApiServerError(errorFields(503)));
    render(
      <ToastProvider>
        <RatingButtons slug="block-drop" />
      </ToastProvider>,
    );
    const like = screen.getByRole('button', { name: 'Like' });
    await waitFor(() => {
      expect(like.hasAttribute('disabled')).toBe(false);
    });
    expect(like.getAttribute('aria-pressed')).toBe('false');
  });

  it('goes away when an admin switched votes off, before or after the page was drawn', async () => {
    const switchedOff = (): ApiForbiddenError =>
      new ApiForbiddenError({ ...errorFields(403), code: 'FEATURE_DISABLED' });
    getRatingMock.mockRejectedValue(switchedOff());
    const { unmount } = render(
      <ToastProvider>
        <RatingButtons slug="block-drop" />
      </ToastProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Like' })).toBeNull();
    });
    unmount();

    const user = userEvent.setup();
    const { like } = await renderButtons({ myVote: null, summary: null });
    voteMock.mockRejectedValue(switchedOff());
    await user.click(like);
    await screen.findByText('Voting is switched off right now.');
    expect(screen.queryByRole('button', { name: 'Like' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dislike' })).toBeNull();
  });
});
