import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import { describe, expect, it } from 'vitest';

import { createHtmlSanitizer } from './sanitize.js';

const sanitize = createHtmlSanitizer({
  webOrigin: 'https://zappyo.games',
  mediaPublicBaseUrl: 'https://assets.zappyo.games',
  trustedLinkHosts: ['docs.godotengine.org'],
});

const MEDIA =
  'https://assets.zappyo.games/media/2026/12/018f0000-0000-7000-8000-000000000000/w640.webp';

describe('sanitize: attacks come out harmless', () => {
  it.each([
    ['a script tag', '<p>Hi</p><script>alert(1)</script>', '<p>Hi</p>'],
    ['a script tag in upper case', '<SCRIPT>alert(1)</SCRIPT>ok', 'ok'],
    ['an event attribute', '<p onclick="alert(1)">Hi</p>', '<p>Hi</p>'],
    [
      'an image error handler',
      `<img src="${MEDIA}" onerror="alert(1)">`,
      `<img src="${MEDIA}" alt="" />`,
    ],
    ['a style attribute', '<p style="position:fixed">Hi</p>', '<p>Hi</p>'],
    ['a style tag', '<style>body{display:none}</style><p>Hi</p>', '<p>Hi</p>'],
    ['an iframe', '<iframe src="https://evil.example"></iframe><p>Hi</p>', '<p>Hi</p>'],
    ['an object and embed', '<object data="x.swf"></object><embed src="x.swf">Hi', 'Hi'],
    [
      'a form',
      '<form action="https://evil.example"><input name="q"><button>Go</button></form>',
      'Go',
    ],
    [
      'an SVG with a script',
      '<svg><script>alert(1)</script><a xlink:href="javascript:alert(1)">x</a></svg>ok',
      'ok',
    ],
    ['a javascript: link', '<a href="javascript:alert(1)">x</a>', '<a>x</a>'],
    [
      'a javascript: link with spaces and case',
      '<a href="  JaVaScRiPt:alert(1)">x</a>',
      '<a>x</a>',
    ],
    ['a javascript: link split by a tab', '<a href="java\tscript:alert(1)">x</a>', '<a>x</a>'],
    [
      'a javascript: link with entities',
      '<a href="&#106;avascript&#58;alert(1)">x</a>',
      '<a>x</a>',
    ],
    ['a data: link', '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>', '<a>x</a>'],
    ['a vbscript: link', '<a href="vbscript:msgbox(1)">x</a>', '<a>x</a>'],
    ['a protocol-relative link', '<a href="//evil.example/x">x</a>', '<a>x</a>'],
    ['a backslash link', '<a href="/\\evil.example">x</a>', '<a>x</a>'],
    ['a data: image', '<img src="data:image/png;base64,AAAA">', ''],
    ['an image from another host', '<img src="https://evil.example/media/x.png">', ''],
    [
      'an image climbing out of /media/',
      '<img src="https://assets.zappyo.games/media/../secret">',
      '',
    ],
    ['a meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.example">Hi', 'Hi'],
    ['a base tag', '<base href="https://evil.example/">Hi', 'Hi'],
    ['an HTML comment', '<!-- <script>alert(1)</script> -->Hi', 'Hi'],
    ['a broken tag', '<p>Hi<img src=x onerror=alert(1)//', '<p>Hi</p>'],
    ['ids and classes', '<p id="x" class="admin-only">Hi</p>', '<p>Hi</p>'],
    [
      'a target and rel from the admin',
      '<a href="/games" target="_blank" rel="opener">x</a>',
      '<a href="/games">x</a>',
    ],
  ])('removes %s', (_name, input, output) => {
    expect(sanitize(input)).toBe(output);
  });
});

describe('sanitize: the shared hostile set (P4-PL-02)', () => {
  it.each(HOSTILE_RICH_TEXT.map((item) => [item.name, item] as const))(
    '%s comes out harmless',
    (_name, { html, mustKeep }) => {
      const output = sanitize(html);
      expect(findUnsafeRichText(output)).toEqual([]);
      if (mustKeep !== undefined) {
        expect(output).toContain(mustKeep);
      }
    },
  );
});

describe('sanitize: allowed formatting survives', () => {
  it('keeps text formatting, headings, lists, quotes and code', () => {
    const html =
      '<h2>Title</h2><h3>Sub</h3><h4>Small</h4><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s><br />next</p>' +
      '<ul><li>one</li></ul><ol start="3"><li>three</li></ol><blockquote>quote</blockquote>' +
      '<pre><code>code</code></pre><hr />';
    expect(sanitize(html)).toBe(html);
  });

  it('turns an h1 into its text, because the page owns h1', () => {
    expect(sanitize('<h1>Big</h1>')).toBe('Big');
  });

  it('keeps tables with numeric spans only', () => {
    expect(
      sanitize(
        '<table><thead><tr><th colspan="2">A</th></tr></thead><tbody><tr><td rowspan="x">1</td><td>2</td></tr></tbody></table>',
      ),
    ).toBe(
      '<table><thead><tr><th colspan="2">A</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
    );
  });

  it('keeps media library images with their alt text and numeric sizes', () => {
    expect(sanitize(`<img src="${MEDIA}" alt="A car" width="640" height="big">`)).toBe(
      `<img src="${MEDIA}" alt="A car" width="640" />`,
    );
  });
});

describe('sanitize: links', () => {
  it('keeps our own paths and links without rel', () => {
    expect(sanitize('<a href="/games/puzzle-run">Play</a>')).toBe(
      '<a href="/games/puzzle-run">Play</a>',
    );
    expect(sanitize('<a href="https://zappyo.games/blog">Blog</a>')).toBe(
      '<a href="https://zappyo.games/blog">Blog</a>',
    );
  });

  it('marks links to other sites noopener nofollow, and trusted hosts noopener only', () => {
    expect(sanitize('<a href="https://example.com/a" title="Ex">x</a>')).toBe(
      '<a href="https://example.com/a" title="Ex" rel="noopener nofollow">x</a>',
    );
    expect(sanitize('<a href="https://docs.godotengine.org/en/">x</a>')).toBe(
      '<a href="https://docs.godotengine.org/en/" rel="noopener">x</a>',
    );
  });

  it('reads the trusted hosts on every call when given a reader', () => {
    let hosts: readonly string[] = [];
    const live = createHtmlSanitizer({
      webOrigin: 'https://zappyo.games',
      mediaPublicBaseUrl: 'https://assets.zappyo.games',
      trustedLinkHosts: () => hosts,
    });
    const link = '<a href="https://Partner.example/x">x</a>';
    expect(live(link)).toBe('<a href="https://partner.example/x" rel="noopener nofollow">x</a>');
    hosts = ['partner.example'];
    expect(live(link)).toBe('<a href="https://partner.example/x" rel="noopener">x</a>');
  });

  it('keeps mailto links', () => {
    expect(sanitize('<a href="mailto:hello@example.com">Mail</a>')).toBe(
      '<a href="mailto:hello@example.com">Mail</a>',
    );
  });

  it('escapes text that looks like markup', () => {
    expect(sanitize('<p>1 &lt; 2 &amp; "quotes"</p>')).toBe('<p>1 &lt; 2 &amp; "quotes"</p>');
  });

  it('returns an empty string for empty input', () => {
    expect(sanitize('')).toBe('');
  });
});
