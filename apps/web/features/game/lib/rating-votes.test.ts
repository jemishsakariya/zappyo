import { describe, expect, it } from 'vitest';

import { nextVote, withVote } from './rating-votes';

const SUMMARY = { likes: 8, dislikes: 2, likePercent: 80 };

describe('rating votes', () => {
  it('takes the vote back when the same button is pressed again', () => {
    expect(nextVote(null, 1)).toBe(1);
    expect(nextVote(1, 1)).toBeNull();
    expect(nextVote(1, -1)).toBe(-1);
    expect(nextVote(-1, -1)).toBeNull();
  });

  it('moves the counts with the vote', () => {
    expect(withVote({ myVote: null, summary: SUMMARY }, 1)).toEqual({
      myVote: 1,
      summary: { likes: 9, dislikes: 2, likePercent: 82 },
    });
    expect(withVote({ myVote: 1, summary: SUMMARY }, -1)).toEqual({
      myVote: -1,
      summary: { likes: 7, dislikes: 3, likePercent: 70 },
    });
    expect(withVote({ myVote: -1, summary: SUMMARY }, null)).toEqual({
      myVote: null,
      summary: { likes: 8, dislikes: 1, likePercent: 89 },
    });
  });

  it('keeps a summary the API holds back unknown', () => {
    expect(withVote({ myVote: null, summary: null }, 1)).toEqual({ myVote: 1, summary: null });
  });

  it('reads no votes as 0%', () => {
    expect(
      withVote({ myVote: 1, summary: { likes: 1, dislikes: 0, likePercent: 100 } }, null),
    ).toEqual({ myVote: null, summary: { likes: 0, dislikes: 0, likePercent: 0 } });
  });
});
