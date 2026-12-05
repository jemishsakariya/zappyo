import { describe, expect, it } from 'vitest';

import { isSecretKey, REMOVED, removeSecrets } from './remove-secrets.js';

describe('removeSecrets', () => {
  it('replaces secret-named keys at any depth and keeps the rest', () => {
    expect(
      removeSecrets({
        email: 'a@zappyo.test',
        password: 'hunter2-hunter2',
        before: { displayName: 'Ana', passwordHash: '$argon2id$…', apiKey: 'k' },
        after: [{ token: 't', inviteToken: 'i', name: 'x' }],
        smtp: { secret: 's', SMTP_PASSWORD: 'p', 'x-csrf-token': 'c', totpSecret: 'q' },
        recoveryCodes: ['a', 'b'],
      }),
    ).toEqual({
      email: 'a@zappyo.test',
      password: REMOVED,
      before: { displayName: 'Ana', passwordHash: REMOVED, apiKey: REMOVED },
      after: [{ token: REMOVED, inviteToken: REMOVED, name: 'x' }],
      smtp: {
        secret: REMOVED,
        SMTP_PASSWORD: REMOVED,
        'x-csrf-token': REMOVED,
        totpSecret: REMOVED,
      },
      recoveryCodes: REMOVED,
    });
  });

  it('turns values into plain JSON', () => {
    expect(
      removeSecrets({
        at: new Date('2026-12-05T10:00:00Z'),
        big: 12n,
        missing: undefined,
        empty: null,
        notANumber: Number.NaN,
        run: () => 1,
      }),
    ).toEqual({
      at: '2026-12-05T10:00:00.000Z',
      big: '12',
      empty: null,
      notANumber: null,
      run: null,
    });
  });

  it('does not treat ordinary keys as secrets', () => {
    for (const key of [
      'email',
      'gameKey',
      'status',
      'lockedUntil',
      'roleKeys',
      'reason',
      'method',
    ]) {
      expect(isSecretKey(key)).toBe(false);
    }
  });
});
