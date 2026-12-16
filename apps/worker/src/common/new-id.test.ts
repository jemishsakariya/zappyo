import { IdSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { newId } from './new-id.js';

describe('newId', () => {
  it('makes ids the API accepts (UUID v7), all different', () => {
    const ids = Array.from({ length: 200 }, () => newId());
    for (const id of ids) {
      expect(IdSchema.safeParse(id).success, id).toBe(true);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('starts with the time, so later ids sort after earlier ones', () => {
    const at = Date.UTC(2026, 11, 16, 12, 0, 0);
    const id = newId(at);
    expect(Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16)).toBe(at);
    expect(newId(at + 1) > id).toBe(true);
  });
});
