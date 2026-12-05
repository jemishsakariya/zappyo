import { describe, expect, it } from 'vitest';

import { oppositeTheme, readStoredTheme, storeTheme, THEME_STORAGE_KEY } from './theme-storage';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: () => {
      values.clear();
    },
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

const blockedStorage: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('theme storage', () => {
  it('reads a saved valid theme and ignores anything else', () => {
    expect(readStoredTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'light' }))).toBe('light');
    expect(readStoredTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'purple' }))).toBeNull();
    expect(readStoredTheme(memoryStorage())).toBeNull();
  });

  it('saves a choice and survives blocked storage', () => {
    const storage = memoryStorage();
    expect(storeTheme(storage, 'dark')).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(storeTheme(blockedStorage, 'dark')).toBe(false);
    expect(readStoredTheme(blockedStorage)).toBeNull();
  });

  it('flips between the two themes', () => {
    expect(oppositeTheme('dark')).toBe('light');
    expect(oppositeTheme('light')).toBe('dark');
  });
});
