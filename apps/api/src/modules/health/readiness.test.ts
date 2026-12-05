import { describe, expect, it } from 'vitest';

import { checkReadiness } from './readiness.js';

describe('checkReadiness', () => {
  it('is ready when every dependency answers', async () => {
    const readiness = await checkReadiness([
      { name: 'database', check: () => Promise.resolve() },
      { name: 'redis', check: () => Promise.resolve() },
    ]);

    expect(readiness).toEqual({ isReady: true, dependencies: { database: 'ok', redis: 'ok' } });
  });

  it('names the dependency that fails', async () => {
    const readiness = await checkReadiness([
      { name: 'database', check: () => Promise.reject(new Error('down')) },
      { name: 'redis', check: () => Promise.resolve() },
    ]);

    expect(readiness).toEqual({ isReady: false, dependencies: { database: 'down', redis: 'ok' } });
  });

  it('counts a dependency that does not answer in time as down', async () => {
    const readiness = await checkReadiness(
      [{ name: 'storage', check: () => new Promise(() => undefined) }],
      20,
    );

    expect(readiness.dependencies).toEqual({ storage: 'down' });
  });
});
