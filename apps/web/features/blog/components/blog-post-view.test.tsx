import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { headingAnchor } from '@zappyo/validation';

import { blogPost } from '@/test/fixtures/blog-post';

import { postBreadcrumb } from '../lib/post-text';

import { BlogPostView } from './blog-post-view';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

function renderPost(post = blogPost()) {
  return render(<BlogPostView post={post} breadcrumb={postBreadcrumb(post)} />);
}

describe('BlogPostView', () => {
  it('links every table-of-contents entry to the heading RichText draws for it', () => {
    const { container } = renderPost();
    const toc = screen.getByRole('navigation', { name: 'On this page' });
    const links = within(toc).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Pick the right kart',
      'Tyres & grip',
      'Practise',
    ]);
    for (const link of links) {
      const anchor = (link.getAttribute('href') ?? '').slice(1);
      const heading = container.querySelector(`[id="${anchor}"]`);
      expect(heading?.tagName).toMatch(/^H[234]$/);
      expect(anchor).toBe(headingAnchor(heading?.textContent ?? ''));
    }
  });

  it('shows no table of contents for a post with fewer than two headings', () => {
    renderPost(
      blogPost({
        contentHtml: '<h2>Only one</h2><p>Text.</p>',
        tableOfContents: [{ level: 2, text: 'Only one', anchor: 'only-one' }],
      }),
    );
    expect(screen.queryByRole('navigation', { name: 'On this page' })).toBeNull();
  });

  it('shows the reading time the API gives, without counting the words again', () => {
    renderPost(blogPost({ contentHtml: `<p>${'word '.repeat(3000)}</p>`, readingTimeMinutes: 2 }));
    expect(screen.getByText('2 min read')).toBeTruthy();
  });

  it('draws the title, author, dates, tags, author box and related posts', () => {
    const { container } = renderPost(blogPost({ updatedAt: '2026-12-05T10:00:00.000Z' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Speedrun tips' })).toBeTruthy();
    expect(screen.getByText('By Sam Lee')).toBeTruthy();
    const times = [...container.querySelectorAll('header time')].map((time) =>
      time.getAttribute('dateTime'),
    );
    expect(times).toEqual(['2026-12-01T09:00:00.000Z', '2026-12-05T10:00:00.000Z']);
    expect(screen.getByRole('list', { name: 'Post tags' }).textContent).toBe('# racing');
    expect(screen.getByRole('complementary', { name: 'About the author' }).textContent).toContain(
      'Sam writes the guides.',
    );
    const related = screen.getByRole('region', { name: 'Related posts' });
    expect(within(related).getByRole('link', { name: 'Drift guide' }).getAttribute('href')).toBe(
      '/blog/drift-guide',
    );
    const header = container.querySelector('header') ?? document.body;
    expect(within(header).getByRole('link', { name: 'Guides' }).getAttribute('href')).toBe(
      '/blog/category/guides',
    );
  });

  it('leaves out what a post does not have', () => {
    renderPost(
      blogPost({
        author: null,
        category: null,
        tags: [],
        relatedPosts: [],
        featuredImageUrl: null,
      }),
    );
    expect(screen.queryByText(/^By /)).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'About the author' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Related posts' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Post tags' })).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
