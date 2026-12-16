import { describe, expect, it } from 'vitest';

import { withOpenParameter } from './use-open-item';

describe('withOpenParameter', () => {
  it('sets the open item and keeps the table state', () => {
    expect(withOpenParameter('status=ALL&page=2', 'm1')).toBe('status=ALL&page=2&open=m1');
    expect(withOpenParameter('open=m1&status=ALL', 'm2')).toBe('open=m2&status=ALL');
  });

  it('removes it on close', () => {
    expect(withOpenParameter('status=ALL&open=m1', null)).toBe('status=ALL');
    expect(withOpenParameter('open=m1', null)).toBe('');
  });
});
