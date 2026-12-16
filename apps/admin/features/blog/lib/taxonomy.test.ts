import { describe, expect, it } from 'vitest';

import { ApiError } from '@/services/api-error';

import { blockedDeleteText, postsText, slugConflictOnField } from './taxonomy';

const TAKEN = new ApiError({
  status: 409,
  code: 'SLUG_TAKEN',
  message: 'Another category already uses this slug.',
  requestId: 'req-1',
});

describe('postsText', () => {
  it('counts posts', () => {
    expect(postsText(1)).toBe('1 post');
    expect(postsText(3)).toBe('3 posts');
  });
});

describe('slugConflictOnField', () => {
  it('puts a duplicate name on the name while the slug follows it', () => {
    const error = slugConflictOnField(TAKEN, { name: 'Game news', slug: 'game-news' }, 'category');
    expect(error).toHaveProperty('details', [
      {
        path: 'body.name',
        message: 'Another category already has this name. Choose another name.',
      },
    ]);
  });

  it('puts a taken slug the admin typed on the slug', () => {
    const error = slugConflictOnField(TAKEN, { name: 'Game news', slug: 'news' }, 'category');
    expect(error).toHaveProperty('details', [
      { path: 'body.slug', message: 'Another category already uses this slug.' },
    ]);
  });

  it('leaves other errors as they are', () => {
    const other = new Error('Down.');
    expect(slugConflictOnField(other, { name: 'A', slug: 'a' }, 'tag')).toBe(other);
  });
});

describe('blockedDeleteText', () => {
  it('says why a category or author in use cannot be deleted, with the count', () => {
    expect(blockedDeleteText(0, 'category')).toBeNull();
    expect(blockedDeleteText(3, 'category')).toBe(
      '3 posts use this category. Move them to another category first, then delete it.',
    );
    expect(blockedDeleteText(1, 'author')).toBe(
      '1 post is written by this author. Choose another author for it first, then delete it.',
    );
  });
});
