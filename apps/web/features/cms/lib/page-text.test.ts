import { describe, expect, it } from 'vitest';

import { pageTextDescription, previewNotice } from './page-text';

describe('page texts', () => {
  it('describes a page by the start of its text', () => {
    expect(
      pageTextDescription('<h2>Who</h2><p>We make <strong>games</strong> &amp; more.</p>'),
    ).toBe('Who We make games & more.');
    expect(pageTextDescription(`<p>${'word '.repeat(60)}</p>`).length).toBeLessThanOrEqual(155);
  });

  it('says whether visitors can see a previewed page', () => {
    expect(previewNotice('DRAFT')).toBe('Preview: this page is a draft. Visitors cannot see it.');
    expect(previewNotice('SCHEDULED')).toContain('scheduled. Visitors cannot see it.');
    expect(previewNotice('PUBLISHED')).toBe(
      'Preview: this page is published. This is how it looks now.',
    );
  });
});
