import { render } from '@testing-library/react';
import { getNonce } from 'get-nonce';
import { describe, expect, it } from 'vitest';

import { StyleNonce } from './style-nonce.js';

describe('StyleNonce', () => {
  it('renders nothing and gives the nonce to the helper Radix reads for its <style> elements', () => {
    const { container } = render(<StyleNonce nonce="abc123==" />);
    expect(container.innerHTML).toBe('');
    expect(getNonce()).toBe('abc123==');
  });
});
