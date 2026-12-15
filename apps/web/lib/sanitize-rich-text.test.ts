import { describe, expect, it } from 'vitest';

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
