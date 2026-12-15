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
});
