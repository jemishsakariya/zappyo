import { describe, expect, it } from 'vitest';

import { cn } from './cn.js';

describe('cn', () => {
  it('joins classes and drops falsy values', () => {
    expect(cn('a', false, undefined, 'b')).toBe('a b');
  });

  it('keeps a type style and a colour together', () => {
    expect(cn('text-meta', 'text-mute')).toBe('text-meta text-mute');
    expect(cn('text-title-card text-danger')).toBe('text-title-card text-danger');
  });

  it('lets the later type style win', () => {
    expect(cn('text-meta', 'text-body')).toBe('text-body');
  });

  it('lets the later colour win', () => {
    expect(cn('bg-surf', 'bg-surf2')).toBe('bg-surf2');
  });
});
