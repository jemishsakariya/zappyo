import { describe, expect, it } from 'vitest';

import { readStoredSidebar, SIDEBAR_STORAGE_KEY, storeSidebar } from './sidebar-storage';

function memoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

const blocked: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('sidebar storage', () => {
  it('uses a prefixed, versioned key', () => {
    expect(SIDEBAR_STORAGE_KEY).toBe('zappyo:sidebar:v1');
  });

  it('reads back a saved choice', () => {
    const storage = memoryStorage();
    expect(storeSidebar(storage, 'rail')).toBe(true);
    expect(readStoredSidebar(storage)).toBe('rail');
  });

  it('ignores nothing saved and unknown values', () => {
    expect(readStoredSidebar(memoryStorage())).toBeNull();
    expect(readStoredSidebar(memoryStorage({ [SIDEBAR_STORAGE_KEY]: 'closed' }))).toBeNull();
    expect(readStoredSidebar(memoryStorage({ [SIDEBAR_STORAGE_KEY]: '"open"' }))).toBeNull();
  });

  it('never throws when storage is blocked', () => {
    expect(readStoredSidebar(blocked)).toBeNull();
    expect(storeSidebar(blocked, 'open')).toBe(false);
  });
});
