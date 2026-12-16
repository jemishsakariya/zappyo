import { describe, expect, it } from 'vitest';

import { findUnsafeRichText, HOSTILE_RICH_TEXT } from './hostile-rich-text.js';

describe('the shared hostile rich-text set', () => {
  it('has unique names', () => {
    const names = HOSTILE_RICH_TEXT.map((item) => item.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(
    HOSTILE_RICH_TEXT.filter((item) => item.name !== 'oversized content').map(
      (item) => [item.name, item.html] as const,
    ),
  )('the checker flags the raw input: %s', (_name, html) => {
    expect(findUnsafeRichText(html)).not.toEqual([]);
  });

  it('passes harmless formatting', () => {
    expect(
      findUnsafeRichText(
        '<h2>Title</h2><p><strong>Bold</strong> <a href="/games" rel="noopener">games</a></p>' +
          '<a href="https://example.org" target="_blank" rel="noopener nofollow">out</a>',
      ),
    ).toEqual([]);
  });
});
