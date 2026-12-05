import { describe, expect, it } from 'vitest';

import { safeNextPath } from './safe-next-path';

describe('safeNextPath', () => {
  it('keeps a path on this site with its query and hash', () => {
    expect(safeNextPath('/')).toBe('/');
    expect(safeNextPath('/system/admin-users?page=2&q=ada#top')).toBe(
      '/system/admin-users?page=2&q=ada#top',
    );
  });

  it('refuses outside URLs outright', () => {
    expect(safeNextPath('https://evil.example/')).toBeNull();
    expect(safeNextPath('//evil.example/path')).toBeNull();
    expect(safeNextPath('/\\evil.example')).toBeNull();
    expect(safeNextPath('/\t/evil.example')).toBeNull();
    expect(safeNextPath('javascript:alert(1)')).toBeNull();
    expect(safeNextPath('http://evil.example')).toBeNull();
    expect(safeNextPath('games')).toBeNull();
    expect(safeNextPath('')).toBeNull();
  });

  it('keeps an encoded newline as plain text in the path', () => {
    expect(safeNextPath('/%0a/evil')).toBe('/%0a/evil');
  });

  it('refuses values that are not one piece of text', () => {
    expect(safeNextPath(undefined)).toBeNull();
    expect(safeNextPath(['/a', '/b'])).toBeNull();
    expect(safeNextPath(`/${'a'.repeat(2001)}`)).toBeNull();
  });
});
