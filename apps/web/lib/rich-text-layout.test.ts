import { headingsOf } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  addHeadingAnchors,
  layOutRichText,
  lazyImages,
  TABLE_SCROLL_BOX_CLASS,
  wrapTables,
} from './rich-text-layout';

describe('heading anchors', () => {
  it('gives each heading a unique id, as the API’s table of contents names it', () => {
    const html = '<h2>How to play</h2><p>x</p><h3>Tips &amp; tricks</h3><h2>How to play</h2>';
    expect(addHeadingAnchors(html)).toBe(
      '<h2 id="how-to-play">How to play</h2><p>x</p><h3 id="tips-tricks">Tips &amp; tricks</h3><h2 id="how-to-play-2">How to play</h2>',
    );
    const ids = [...addHeadingAnchors(html).matchAll(/id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids).toEqual(headingsOf(html).map((heading) => heading.anchor));
  });

  it('leaves a heading with no text, and h1, h5 and h6, without an id', () => {
    const html = '<h2> </h2><h1>Page</h1><h5>Small</h5><h4><em>Deep</em></h4>';
    expect(addHeadingAnchors(html)).toBe(
      '<h2> </h2><h1>Page</h1><h5>Small</h5><h4 id="deep"><em>Deep</em></h4>',
    );
  });
});

describe('tables', () => {
  it('puts each table in a box that scrolls sideways and can take the focus', () => {
    expect(wrapTables('<table><tr><td>a</td></tr></table><p>b</p>')).toBe(
      `<div class="${TABLE_SCROLL_BOX_CLASS}" tabindex="0"><table><tr><td>a</td></tr></table></div><p>b</p>`,
    );
    expect(TABLE_SCROLL_BOX_CLASS).toContain('overflow-x-auto');
  });
});

describe('images', () => {
  it('loads images lazily', () => {
    expect(lazyImages('<img src="https://assets.zappyo.test/a.png" alt="" />')).toBe(
      '<img loading="lazy" decoding="async" src="https://assets.zappyo.test/a.png" alt="" />',
    );
  });
});

describe('layOutRichText', () => {
  it('runs every pass', () => {
    const out = layOutRichText('<h2>A</h2><table><tr><td><img src="x" /></td></tr></table>');
    expect(out).toContain('<h2 id="a">');
    expect(out).toContain('tabindex="0"><table>');
    expect(out).toContain('<img loading="lazy"');
  });
});
