import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import { describe, expect, it } from 'vitest';

import { layOutRichText } from './rich-text-layout';
import { sanitizeRichText } from './sanitize-rich-text';

const ORIGINS = { webOrigin: 'https://zappyo.test', mediaOrigin: 'https://assets.zappyo.test' };

function clean(html: string): string {
  return sanitizeRichText(html, ORIGINS);
}

describe('sanitizeRichText', () => {
  it('keeps the allowed tags', () => {
    expect(clean('<h2>Play</h2><p>Fast <strong>fun</strong>.</p><ul><li>One</li></ul>')).toBe(
      '<h2>Play</h2><p>Fast <strong>fun</strong>.</p><ul><li>One</li></ul>',
    );
  });

  it('removes scripts, event attributes, styles and iframes', () => {
    expect(
      clean(
        '<p onclick="x()" style="color:red">Hi</p><script>alert(1)</script><iframe src="https://x.test"></iframe>',
      ),
    ).toBe('<p>Hi</p>');
  });

  it('drops javascript: links and marks links to other sites', () => {
    expect(clean('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(clean('<a href="https://other.test/a" target="_blank">x</a>')).toBe(
      '<a href="https://other.test/a" rel="noopener nofollow">x</a>',
    );
    expect(clean('<a href="/games/block-drop">x</a>')).toBe('<a href="/games/block-drop">x</a>');
    expect(clean('<a href="https://zappyo.test/about-us">x</a>')).toBe(
      '<a href="https://zappyo.test/about-us">x</a>',
    );
  });

  it('keeps images from our assets host only', () => {
    expect(
      clean('<img src="https://assets.zappyo.test/media/a/w640.webp" alt="A" width="640">'),
    ).toBe('<img src="https://assets.zappyo.test/media/a/w640.webp" alt="A" width="640" />');
    expect(clean('<p>x</p><img src="https://evil.test/a.png">')).toBe('<p>x</p>');
  });
});

describe('the shared hostile set (P4-PL-02), through the whole renderer', () => {
  it.each(HOSTILE_RICH_TEXT.map((item) => [item.name, item] as const))(
    '%s comes out harmless',
    (_name, { html, mustKeep }) => {
      // What `RichText` draws: the cleaned HTML, then the heading anchors, table boxes and lazy images.
      const output = layOutRichText(clean(html));
      expect(findUnsafeRichText(output)).toEqual([]);
      if (mustKeep !== undefined) {
        expect(output).toContain(mustKeep);
      }
    },
  );
});
