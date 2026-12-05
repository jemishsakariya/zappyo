import { describe, expect, it } from 'vitest';

import { oppositeTheme, readStoredTheme, storeTheme, THEME_STORAGE_KEY } from './theme-storage';

function memoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

const blockedStorage: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('theme storage', () => {
  it('reads a saved theme', () => {
    expect(readStoredTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'light' }))).toBe('light');
    expect(readStoredTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }))).toBe('dark');
  });

  it.each([
    ['nothing saved', {}],
    ['an unknown value', { [THEME_STORAGE_KEY]: 'purple' }],
    ['JSON', { [THEME_STORAGE_KEY]: '"light"' }],
  ])('ignores %s', (_name, values) => {
    expect(readStoredTheme(memoryStorage(values))).toBeNull();
  });

  it('never throws when storage is blocked', () => {
    expect(readStoredTheme(blockedStorage)).toBeNull();
    expect(storeTheme(blockedStorage, 'light')).toBe(false);
  });

  it('saves under the versioned zappyo key', () => {
    const storage = memoryStorage();
    expect(storeTheme(storage, 'light')).toBe(true);
    expect(storage.getItem('zappyo:theme:v1')).toBe('light');
  });

  it('knows the opposite theme', () => {
    expect(oppositeTheme('dark')).toBe('light');
    expect(oppositeTheme('light')).toBe('dark');
  });
});
