import { describe, expect, it } from 'vitest';

import { DbNull } from './generated/prisma/internal/prismaNamespace.js';
import { jsonColumnValue, NotJsonError } from './json.js';

describe('jsonColumnValue', () => {
  it('stores nothing for null', () => {
    expect(jsonColumnValue(null)).toBe(DbNull);
  });

  it('keeps a nested JSON object and drops undefined keys', () => {
    expect(
      jsonColumnValue({
        type: 'doc',
        content: [{ text: 'Hi', level: 2, bold: true, mark: null }],
        gone: undefined,
      }),
    ).toEqual({ type: 'doc', content: [{ text: 'Hi', level: 2, bold: true, mark: null }] });
  });

  it('refuses values JSON cannot hold', () => {
    expect(() => jsonColumnValue({ size: Number.NaN })).toThrow(NotJsonError);
    expect(() => jsonColumnValue({ list: [() => 1] })).toThrow('$.list[0]');
  });
});
