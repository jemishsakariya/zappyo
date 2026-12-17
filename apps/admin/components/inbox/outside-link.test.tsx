import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { attributeOf } from '@/test/dom-text';

import { OutsideLink, isWebAddress } from './outside-link';

describe('isWebAddress', () => {
  it('accepts only http and https addresses (security.md section 7)', () => {
    expect(isWebAddress('https://pixelforge.test')).toBe(true);
    expect(isWebAddress('http://pixelforge.test/game')).toBe(true);
    expect(isWebAddress('javascript:alert(1)')).toBe(false);
    expect(isWebAddress('data:text/html,hi')).toBe(false);
    expect(isWebAddress('not an address')).toBe(false);
  });
});

describe('OutsideLink', () => {
  it('shows a web address with a button that opens it in a new tab, without referrer or follow', () => {
    render(<OutsideLink url="https://pixelforge.test" name="the website" />);
    expect(screen.getByText('https://pixelforge.test')).toBeDefined();
    const link = screen.getByRole('link', { name: 'Open the website in a new tab' });
    expect(attributeOf(link, 'href')).toBe('https://pixelforge.test');
    expect(attributeOf(link, 'target')).toBe('_blank');
    expect(attributeOf(link, 'rel')).toBe('noopener noreferrer nofollow');
  });

  it('keeps any other kind of address as text, with nothing to click', () => {
    render(<OutsideLink url="javascript:alert(1)" name="the website" />);
    expect(screen.getByText('javascript:alert(1)')).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
