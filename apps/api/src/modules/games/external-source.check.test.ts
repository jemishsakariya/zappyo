import { describe, expect, it } from 'vitest';

import { allowsFraming, isTrustedHost, sourceAllows } from './external-source.check.js';

const WEB_ORIGIN = 'https://zappyo.games';
const ORIGIN = new URL(WEB_ORIGIN);

describe('isTrustedHost', () => {
  const domains = ['gamezop.com', 'html5games.com'];

  it('accepts a listed domain and its subdomains', () => {
    expect(isTrustedHost('gamezop.com', domains)).toBe(true);
    expect(isTrustedHost('www.gamezop.com', domains)).toBe(true);
    expect(isTrustedHost('a.b.html5games.com', domains)).toBe(true);
    expect(isTrustedHost('WWW.GameZop.com.', domains)).toBe(true);
  });

  it('refuses other hosts, look-alikes and an empty list', () => {
    expect(isTrustedHost('evilgamezop.com', domains)).toBe(false);
    expect(isTrustedHost('gamezop.com.evil.net', domains)).toBe(false);
    expect(isTrustedHost('example.com', domains)).toBe(false);
    expect(isTrustedHost('gamezop.com', [])).toBe(false);
  });
});

describe('sourceAllows (one frame-ancestors source)', () => {
  it('allows *, our scheme and our host', () => {
    for (const source of [
      '*',
      'https:',
      'http:',
      'zappyo.games',
      'https://zappyo.games',
      'http://zappyo.games',
      'HTTPS://ZAPPYO.GAMES',
      'https://zappyo.games:443',
      'https://zappyo.games:*',
      'https://zappyo.games/play/',
    ]) {
      expect(sourceAllows(source, ORIGIN), source).toBe(true);
    }
  });

  it('allows a wildcard only for a subdomain', () => {
    const www = new URL('https://www.zappyo.games');
    expect(sourceAllows('*.zappyo.games', www)).toBe(true);
    expect(sourceAllows('https://*.zappyo.games', www)).toBe(true);
    expect(sourceAllows('*.zappyo.games', ORIGIN)).toBe(false);
  });

  it('refuses keywords, other hosts, schemes and ports', () => {
    for (const source of [
      "'none'",
      "'self'",
      'data:',
      'wss:',
      'other.games',
      'zappyo.games.evil.net',
      'evilzappyo.games',
      'https://zappyo.games:8443',
      'ftp://zappyo.games',
      '%%%',
    ]) {
      expect(sourceAllows(source, ORIGIN), source).toBe(false);
    }
  });

  it('matches a non-default port only when it is named', () => {
    const local = new URL('http://localhost:3000');
    expect(sourceAllows('localhost:3000', local)).toBe(true);
    expect(sourceAllows('http://localhost:*', local)).toBe(true);
    expect(sourceAllows('localhost', local)).toBe(false);
    expect(sourceAllows('http://localhost:80', new URL('http://localhost'))).toBe(true);
  });
});

describe('allowsFraming', () => {
  it('allows a page with no framing headers', () => {
    expect(allowsFraming({}, WEB_ORIGIN)).toBe(true);
    expect(
      allowsFraming({ 'content-security-policy': "default-src 'self'; img-src *" }, WEB_ORIGIN),
    ).toBe(true);
  });

  it('refuses X-Frame-Options DENY and SAMEORIGIN, in any case', () => {
    expect(allowsFraming({ 'x-frame-options': 'DENY' }, WEB_ORIGIN)).toBe(false);
    expect(allowsFraming({ 'x-frame-options': 'sameorigin' }, WEB_ORIGIN)).toBe(false);
    expect(allowsFraming({ 'x-frame-options': ' SameOrigin ' }, WEB_ORIGIN)).toBe(false);
    // Two values joined by a comma: either one refusing is enough.
    expect(allowsFraming({ 'x-frame-options': 'ALLOWALL, DENY' }, WEB_ORIGIN)).toBe(false);
  });

  it('reads ALLOW-FROM for our origin only, and ignores values browsers ignore', () => {
    expect(allowsFraming({ 'x-frame-options': `ALLOW-FROM ${WEB_ORIGIN}/` }, WEB_ORIGIN)).toBe(
      true,
    );
    expect(allowsFraming({ 'x-frame-options': 'ALLOW-FROM https://other.games' }, WEB_ORIGIN)).toBe(
      false,
    );
    expect(allowsFraming({ 'x-frame-options': 'ALLOW-FROM nonsense' }, WEB_ORIGIN)).toBe(false);
    expect(allowsFraming({ 'x-frame-options': 'ALLOWALL' }, WEB_ORIGIN)).toBe(true);
  });

  it('refuses a restrictive frame-ancestors', () => {
    for (const policy of [
      "frame-ancestors 'none'",
      "frame-ancestors 'self'",
      'default-src *; frame-ancestors https://partner.games',
      'frame-ancestors',
    ]) {
      expect(allowsFraming({ 'content-security-policy': policy }, WEB_ORIGIN), policy).toBe(false);
    }
  });

  it('allows a frame-ancestors that names us, and it wins over X-Frame-Options', () => {
    expect(
      allowsFraming(
        { 'content-security-policy': "frame-ancestors 'self' https://zappyo.games" },
        WEB_ORIGIN,
      ),
    ).toBe(true);
    expect(
      allowsFraming(
        { 'content-security-policy': 'frame-ancestors *', 'x-frame-options': 'DENY' },
        WEB_ORIGIN,
      ),
    ).toBe(true);
    expect(
      allowsFraming(
        { 'content-security-policy': 'FRAME-ANCESTORS https:', 'x-frame-options': 'DENY' },
        WEB_ORIGIN,
      ),
    ).toBe(true);
  });

  it('needs every policy that has frame-ancestors to allow us', () => {
    expect(
      allowsFraming(
        { 'content-security-policy': "frame-ancestors *, frame-ancestors 'none'" },
        WEB_ORIGIN,
      ),
    ).toBe(false);
    expect(
      allowsFraming(
        { 'content-security-policy': ['frame-ancestors *', "default-src 'self'"] },
        WEB_ORIGIN,
      ),
    ).toBe(true);
  });

  it('ignores a report-only policy', () => {
    expect(
      allowsFraming(
        { 'content-security-policy-report-only': "frame-ancestors 'none'" },
        WEB_ORIGIN,
      ),
    ).toBe(true);
  });
});
