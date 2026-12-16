import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import { describe, expect, it, vi } from 'vitest';

import { sanitizeRichText } from './sanitize-rich-text';

const MEDIA = 'https://assets.example.test/media/2026/12/a/w640.webp';
const clean = (html: string): string =>
  sanitizeRichText(html, { mediaBaseUrl: 'https://assets.example.test' });

describe('sanitizeRichText: attacks come out harmless', () => {
  it.each([
    ['a script tag', '<p>Hi</p><script>alert(1)</script>', '<p>Hi</p>'],
    ['an event attribute', '<p onclick="alert(1)">Hi</p>', '<p>Hi</p>'],
    ['an image error handler', `<img src="${MEDIA}" onerror="alert(1)">`, `<img src="${MEDIA}">`],
    ['a style attribute', '<p style="position:fixed">Hi</p>', '<p>Hi</p>'],
    ['a style tag', '<style>p{display:none}</style><p>Hi</p>', '<p>Hi</p>'],
    ['an iframe', '<iframe src="https://evil.example"></iframe><p>Hi</p>', '<p>Hi</p>'],
    ['an object', '<object data="x.swf"></object>Hi', 'Hi'],
    ['a form', '<form action="https://evil.example"><button>Go</button></form>', 'Go'],
    ['an SVG with a script', '<svg><script>alert(1)</script></svg>ok', 'ok'],
    ['a javascript: link', '<a href="javascript:alert(1)">x</a>', '<a>x</a>'],
    [
      'a javascript: link with entities',
      '<a href="&#106;avascript&#58;alert(1)">x</a>',
      '<a>x</a>',
    ],
    ['a data: link', '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>', '<a>x</a>'],
    ['a protocol-relative link', '<a href="//evil.example/x">x</a>', '<a>x</a>'],
    ['a data: image', '<img src="data:image/png;base64,AAAA">', ''],
    ['an image from another host', '<img src="https://evil.example/media/x.png">', ''],
    ['an image climbing out of /media/', '<img src="https://assets.example.test/media/../x">', ''],
    ['ids, classes and data attributes', '<p id="a" class="b" data-x="1">Hi</p>', '<p>Hi</p>'],
    ['a heading 1', '<h1>Title</h1>', 'Title'],
    ['an attribute another tag may have', '<p title="x" start="2">Hi</p>', '<p>Hi</p>'],
    [
      'form fields, whose text goes too',
      '<p>Hi</p><textarea>secret</textarea><select><option>One</option></select>',
      '<p>Hi</p>',
    ],
    ['a size that is not a number', `<img src="${MEDIA}" width="100%">`, `<img src="${MEDIA}">`],
  ])('%s', (_name, html, expected) => {
    expect(clean(html)).toBe(expected);
  });
});

describe('sanitizeRichText: allowed content stays', () => {
  it('keeps formatting, lists, quotes, tables and media images', () => {
    const html =
      '<h2>Play</h2><p><strong>Bold</strong> <em>it</em> <u>u</u> <s>s</s> <code>c</code><br></p>' +
      '<ol start="3"><li>One</li></ol><ul><li>Two</li></ul><blockquote><p>Q</p></blockquote><hr>' +
      `<img src="${MEDIA}" alt="A ship" width="640" height="360">` +
      '<table><thead><tr><th colspan="2">H</th></tr></thead><tbody><tr><td rowspan="1">D</td></tr></tbody></table>';
    expect(clean(html)).toBe(html);
  });

  it('keeps allowed links, and marks web links noopener noreferrer', () => {
    expect(clean('<a href="https://example.com" rel="author" title="T">x</a>')).toBe(
      '<a href="https://example.com/" title="T" rel="noopener noreferrer">x</a>',
    );
    expect(clean('<a href="/games/space-run">x</a>')).toBe('<a href="/games/space-run">x</a>');
    expect(clean('<a href="mailto:hi@zappyo.games">x</a>')).toBe(
      '<a href="mailto:hi@zappyo.games">x</a>',
    );
  });
});

describe('sanitizeRichText without a browser', () => {
  it('refuses to run, rather than hand the HTML back uncleaned', () => {
    vi.stubGlobal('window', undefined);
    try {
      expect(() => clean('<p onclick="alert(1)">Hi</p>')).toThrow(
        'sanitizeRichText runs only in the browser.',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('sanitizeRichText: the shared hostile set (P4-PL-02)', () => {
  it.each(HOSTILE_RICH_TEXT.map((item) => [item.name, item] as const))(
    '%s comes out harmless',
    (_name, { html, mustKeep }) => {
      const output = clean(html);
      expect(findUnsafeRichText(output)).toEqual([]);
      if (mustKeep !== undefined) {
        expect(output).toContain(mustKeep);
      }
    },
  );
});
