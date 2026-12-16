import { describe, expect, it, vi } from 'vitest';

import { isTokenShaped, takeTokenFromAddress } from './address-token';

/** A token of the API's shape: 32 random bytes in base64url. */
const TOKEN = 'q'.repeat(43);

function addressBar(href: string) {
  return {
    location: { href },
    history: { state: { from: 'next' }, replaceState: vi.fn() },
  };
}

describe('takeTokenFromAddress', () => {
  it('reads the token and replaces the address without it, keeping the rest', () => {
    const bar = addressBar(`https://zappyo.test/submit-game/status?utm=mail&token=${TOKEN}#files`);
    expect(takeTokenFromAddress(bar)).toBe(TOKEN);
    expect(bar.history.replaceState).toHaveBeenCalledWith(
      { from: 'next' },
      '',
      '/submit-game/status?utm=mail#files',
    );
  });

  it('leaves a bare path when the token was the only value', () => {
    const bar = addressBar(`https://zappyo.test/submit-game/verify?token=${TOKEN}`);
    expect(takeTokenFromAddress(bar)).toBe(TOKEN);
    expect(bar.history.replaceState).toHaveBeenCalledWith(
      { from: 'next' },
      '',
      '/submit-game/verify',
    );
  });

  it('changes nothing when the address has no token', () => {
    const bar = addressBar('https://zappyo.test/submit-game/verify');
    expect(takeTokenFromAddress(bar)).toBe(null);
    expect(bar.history.replaceState).not.toHaveBeenCalled();
  });
});

describe('isTokenShaped', () => {
  it('accepts only a token of the API’s shape', () => {
    expect(isTokenShaped(TOKEN)).toBe(true);
    expect(isTokenShaped(null)).toBe(false);
    expect(isTokenShaped('')).toBe(false);
    expect(isTokenShaped('not a token')).toBe(false);
  });
});
