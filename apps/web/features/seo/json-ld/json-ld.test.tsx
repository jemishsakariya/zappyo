import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { JsonLd } from './json-ld';

describe('JsonLd', () => {
  it('writes the present nodes into one script that carries the nonce', () => {
    const { container } = render(
      <JsonLd nodes={[{ '@type': 'Thing', name: 'A' }, null]} nonce="abc" />,
    );
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.getAttribute('nonce')).toBe('abc');
    expect(JSON.parse(script?.textContent ?? '')).toEqual({
      '@context': 'https://schema.org',
      '@graph': [{ '@type': 'Thing', name: 'A' }],
    });
  });

  it('writes nothing when every node is left out', () => {
    const { container } = render(<JsonLd nodes={[null]} nonce="abc" />);
    expect(container.innerHTML).toBe('');
  });
});
