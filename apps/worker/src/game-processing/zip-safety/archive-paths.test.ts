import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { decodeEntryName, resolveInside } from './archive-paths.js';

describe('decodeEntryName', () => {
  it('reads UTF-8 and refuses anything else', () => {
    expect(decodeEntryName(Buffer.from('img/café.png'))).toBe('img/café.png');
    expect(decodeEntryName(Buffer.from([0x69, 0xff, 0x2e]))).toBeUndefined();
  });
});

describe('resolveInside', () => {
  const folder = resolve('/tmp/zappyo-build');

  it('builds the target inside the folder', () => {
    expect(resolveInside(folder, 'js/game.js')).toBe(join(folder, 'js', 'game.js'));
  });

  it.each(['../x', '/etc/passwd', '', 'js/../../x'])('refuses %j', (path) => {
    expect(() => resolveInside(folder, path)).toThrow('does not stay inside the build folder');
  });
});
