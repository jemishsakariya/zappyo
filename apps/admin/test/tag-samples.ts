import type { AdminTag, ListTagsQuery } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/** Sample tags for the tags tests. */

export function sampleTag(overrides: Partial<AdminTag> = {}): AdminTag {
  const id = overrides.id ?? 'puzzle';
  return {
    id,
    slug: id,
    name: 'Puzzle',
    description: '',
    isVisible: true,
    isIndexable: true,
    gamesCount: 0,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Puzzle (3 games), Logic (1 game), Pixel art (hidden, no games). */
export function sampleTags(): AdminTag[] {
  return [
    sampleTag({ id: 'puzzle', name: 'Puzzle', gamesCount: 3 }),
    sampleTag({ id: 'logic', name: 'Logic', gamesCount: 1 }),
    sampleTag({ id: 'pixel-art', name: 'Pixel art', isVisible: false }),
  ];
}

/** Answers a list request as the API would: the tags whose name or slug has `q`, one page of them. */
export function tagPage(tags: readonly AdminTag[], params: ListTagsQuery): ListResult<AdminTag> {
  const q = params.q?.toLowerCase();
  const matching = tags.filter(
    (tag) => q === undefined || tag.name.toLowerCase().includes(q) || tag.slug.includes(q),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}
