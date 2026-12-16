import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RichText } from './rich-text';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

describe('RichText', () => {
  it('draws the cleaned HTML', () => {
    const { container } = render(<RichText html={'<p>Hello</p><script>alert(1)</script>'} />);
    expect(container.innerHTML).toContain('<p>Hello</p>');
    expect(container.querySelector('script')).toBeNull();
  });

  it('draws nothing when no text is left', () => {
    const { container } = render(<RichText html={'<p> </p><script>alert(1)</script>'} />);
    expect(container.innerHTML).toBe('');
  });

  it('puts no space above its first block, whatever it is (a list, a heading)', () => {
    const { container } = render(<RichText html={'<ul><li>Ten tracks</li></ul>'} />);
    expect(container.firstElementChild?.className).toContain('[&>:first-child]:mt-0');
  });

  it('removes unsafe markup and off-host images but keeps the allowed blocks', () => {
    const { container } = render(
      <RichText
        html={[
          '<h2 onclick="x()" style="color:red">Title</h2>',
          '<p><a href="javascript:alert(1)">bad</a> <a href="https://example.com">out</a></p>',
          '<iframe src="https://example.com"></iframe>',
          '<img src="https://elsewhere.test/a.png" alt="no" />',
          '<img src="https://assets.zappyo.test/media/a/w640.webp" alt="ok" width="640" height="360" />',
          '<ul><li>one</li></ul><blockquote>q</blockquote>',
        ].join('')}
      />,
    );
    const html = container.innerHTML;
    expect(html).not.toMatch(/onclick|style=|javascript:|iframe|elsewhere\.test/);
    const links = [...container.querySelectorAll('a')];
    expect(links.find((link) => link.textContent === 'out')?.getAttribute('rel')).toBe(
      'noopener nofollow',
    );
    expect(links.find((link) => link.textContent === 'bad')?.hasAttribute('href')).toBe(false);
    const image = container.querySelector('img');
    expect(image?.getAttribute('src')).toBe('https://assets.zappyo.test/media/a/w640.webp');
    expect(image?.getAttribute('width')).toBe('640');
    expect(image?.getAttribute('loading')).toBe('lazy');
    expect(container.querySelector('ul li')?.textContent).toBe('one');
    expect(container.querySelector('blockquote')?.textContent).toBe('q');
  });

  it('gives headings unique ids and puts tables in a scroll box', () => {
    const { container } = render(
      <RichText html={'<h2>Tips</h2><h2>Tips</h2><table><tr><td>a</td></tr></table>'} />,
    );
    expect([...container.querySelectorAll('h2')].map((heading) => heading.id)).toEqual([
      'tips',
      'tips-2',
    ]);
    const box = container.querySelector('table')?.parentElement;
    expect(box?.getAttribute('tabindex')).toBe('0');
    expect(box?.className).toContain('overflow-x-auto');
  });
});
