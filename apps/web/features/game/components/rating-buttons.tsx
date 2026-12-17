'use client';

import type { GameRating, RatingValue } from '@zappyo/validation';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useEffect, useState, type JSX } from 'react';

import { Button, IconButton, useToast } from '@zappyo/ui';

import { formatCompactCount, formatCount } from '@/features/catalog';
import { ApiRateLimitedError, isFeatureDisabled } from '@/services/api-errors';
import { getRating, removeVote, vote } from '@/services/ratings.service';

import { nextVote, withVote } from '../lib/rating-votes';

export type RatingButtonsProps = {
  /** The game voted on. */
  slug: string;
};

const NO_RATING: GameRating = { myVote: null, summary: null };

/**
 * What a failed vote tells the visitor, in a toast: the buttons are already back as they were, so nothing
 * on the page needs fixing.
 */
function messageFor(error: unknown): string {
  if (isFeatureDisabled(error)) {
    return 'Voting is switched off right now.';
  }
  return error instanceof ApiRateLimitedError
    ? 'You are voting too fast. Wait a minute and try again.'
    : 'Your vote was not saved. Try again.';
}

/**
 * Like (with its count) and Dislike in the player's action bar (P3-FE-13, decision BE-0022). The
 * visitor's own vote is read in the browser when the page opens; a click shows the new vote at once and
 * puts the old one back if the API refuses it. The count shows only once the API gives a summary (enough
 * votes). Voting needs no account: the API remembers a visitor by its own cookie. When an admin switched
 * votes off after the page was drawn, the API answers `403 FEATURE_DISABLED` and the buttons go away.
 */
export function RatingButtons({ slug }: RatingButtonsProps): JSX.Element | null {
  const [rating, setRating] = useState<GameRating | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSwitchedOff, setIsSwitchedOff] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    const controller = new AbortController();
    getRating(slug, controller.signal).then(setRating, (error: unknown) => {
      if (controller.signal.aborted) {
        return;
      }
      if (isFeatureDisabled(error)) {
        setIsSwitchedOff(true);
        return;
      }
      // Without the visitor's own vote the buttons still work; the first vote's answer fills it in.
      setRating(NO_RATING);
    });
    return () => {
      controller.abort();
    };
  }, [slug]);

  const choose = (clicked: RatingValue): void => {
    if (rating === null) {
      return;
    }
    const before = rating;
    const after = nextVote(before.myVote, clicked);
    setRating(withVote(before, after));
    setIsSaving(true);
    (after === null ? removeVote(slug) : vote(slug, after)).then(
      (saved) => {
        setRating(saved);
        setIsSaving(false);
      },
      (error: unknown) => {
        setRating(before);
        showToast(messageFor(error));
        setIsSaving(false);
        setIsSwitchedOff(isFeatureDisabled(error));
      },
    );
  };

  if (isSwitchedOff) {
    return null;
  }

  const isDisabled = rating === null || isSaving;
  const likes = rating?.summary?.likes ?? null;
  const isLiked = rating?.myVote === 1;
  const isDisliked = rating?.myVote === -1;

  return (
    <>
      <Button
        size="action"
        variant={isLiked ? 'accent' : 'soft'}
        aria-pressed={isLiked}
        aria-label={likes === null ? 'Like' : `Like, ${formatCount(likes)} likes`}
        disabled={isDisabled}
        onClick={() => {
          choose(1);
        }}
      >
        <ThumbsUp aria-hidden="true" className="size-4" />
        {likes === null ? null : <span>{formatCompactCount(likes)}</span>}
      </Button>
      <IconButton
        size="action"
        variant={isDisliked ? 'solid' : 'soft'}
        aria-label="Dislike"
        aria-pressed={isDisliked}
        disabled={isDisabled}
        onClick={() => {
          choose(-1);
        }}
      >
        <ThumbsDown aria-hidden="true" />
      </IconButton>
    </>
  );
}
