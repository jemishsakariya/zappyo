import { describe, expect, it } from 'vitest';

import { isRichTextImageSource, isRichTextNumber, parseRichTextLink } from './rich-text-rules.js';

describe('parseRichTextLink', () => {
  it.each([
    ['https://example.com/a', { kind: 'web', href: 'https://example.com/a' }],
    ['  http://example.com  ', { kind: 'web', href: 'http://example.com/' }],
    ['mailto:hi@zappyo.games', { kind: 'mailto', href: 'mailto:hi@zappyo.games' }],
    ['/games/space-run', { kind: 'path', href: '/games/space-run' }],
  ])('keeps %s', (raw, expected) => {
    expect(parseRichTextLink(raw)).toMatchObject(expected);
  });

  it.each([
    'javascript:alert(1)',
    '  JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox(1)',
    'ftp://example.com',
    '//evil.example/x',
    '/\\evil.example',
    'games/space-run',
    '',
    undefined,
  ])('refuses %s', (raw) => {
    expect(parseRichTextLink(raw)).toBeNull();
  });

  it('gives the origin and host of a web address', () => {
    expect(parseRichTextLink('https://Docs.Example.com/x?y=1')).toEqual({
      kind: 'web',
      href: 'https://docs.example.com/x?y=1',
      origin: 'https://docs.example.com',
      hostname: 'docs.example.com',
    });
  });
});

describe('isRichTextImageSource', () => {
  const base = 'https://assets.zappyo.games/';
  it.each([
    ['https://assets.zappyo.games/media/2026/12/a/w640.webp', true],
    ['https://assets.zappyo.games/media/../secret', false],
    ['https://assets.zappyo.games/other/x.png', false],
    ['https://evil.example/media/x.png', false],
    ['https://assets.zappyo.games.evil.example/media/x.png', false],
    ['data:image/png;base64,AAAA', false],
    [undefined, false],
  ])('%s → %s', (src, expected) => {
    expect(isRichTextImageSource(src, base)).toBe(expected);
  });
});

describe('isRichTextNumber', () => {
  it.each([
    ['3', true],
    [' 640 ', true],
    ['12345', false],
    ['-1', false],
    ['1.5', false],
    ['10px', false],
    [undefined, false],
  ])('%s → %s', (value, expected) => {
    expect(isRichTextNumber(value)).toBe(expected);
  });
});
