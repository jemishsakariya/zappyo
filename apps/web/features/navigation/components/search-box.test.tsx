import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SearchBox } from './search-box';

describe('SearchBox', () => {
  it('is a search form that sends q to /search', () => {
    render(<SearchBox />);
    const form = screen.getByRole('search', { name: 'Site search' });
    expect(form.getAttribute('action')).toBe('/search');
    expect(form.getAttribute('method')).toBe('get');
    expect(screen.getByRole('searchbox', { name: 'Search games' }).getAttribute('name')).toBe('q');
  });

  it('takes another landmark name when a page has a second search box', () => {
    render(<SearchBox label="Find a game" />);
    expect(screen.getByRole('search', { name: 'Find a game' })).toBeDefined();
  });

  it('shows Clear only with text, and Clear empties the box and keeps focus in it', async () => {
    const user = userEvent.setup();
    render(<SearchBox />);
    const input = screen.getByRole('searchbox', { name: 'Search games' });
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();

    await user.type(input, 'puzzle');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(input).toHaveProperty('value', '');
    expect(document.activeElement).toBe(input);
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('starts with the given text and keeps to the API’s length limit', () => {
    render(<SearchBox label="Search again" initialText="neon" />);
    const input = screen.getByRole('searchbox', { name: 'Search games' });
    expect(input).toHaveProperty('value', 'neon');
    expect(input.getAttribute('maxlength')).toBe('100');
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDefined();
  });
});
