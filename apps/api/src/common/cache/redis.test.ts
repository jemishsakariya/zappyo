import { describe, expect, it } from 'vitest';

import { createRedisKeys } from './redis.js';

describe('createRedisKeys', () => {
  it('builds zappyo:{env}:{area}:{rest} with the short environment name', () => {
    expect(createRedisKeys('production').key('rl', 'login', 'ip', 'abc')).toBe(
      'zappyo:prod:rl:login:ip:abc',
    );
    expect(createRedisKeys('development').key('cache', 'homepage')).toBe(
      'zappyo:dev:cache:homepage',
    );
  });

  it('adds the scope after the environment', () => {
    expect(createRedisKeys('test', 'file1').key('sess:admin', 'hash')).toBe(
      'zappyo:test:file1:sess:admin:hash',
    );
  });

  it.each(['', 'has space', 'new\nline'])('refuses the key part %j', (part) => {
    expect(() => createRedisKeys('test').key('cache', part)).toThrow(/Invalid Redis key part/);
  });
});
