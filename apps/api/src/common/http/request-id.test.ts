import { describe, expect, it } from 'vitest';

import { createRequestIdGenerator } from './request-id.js';
import { createProxyTrust } from './trusted-proxies.js';

function fakeRequest(remoteAddress: string, requestId?: string) {
  return {
    headers: requestId === undefined ? {} : { 'x-request-id': requestId },
    socket: { remoteAddress },
  };
}

describe('createRequestIdGenerator', () => {
  const generate = createRequestIdGenerator(createProxyTrust(['10.0.0.0/8']));

  it('reuses the id sent by a trusted proxy', () => {
    expect(generate(fakeRequest('10.1.2.3', 'proxy-id-1'))).toBe('proxy-id-1');
  });

  it('reuses the id when the proxy address arrives as an IPv6-mapped IPv4 address', () => {
    expect(generate(fakeRequest('::ffff:10.1.2.3', 'proxy-id-1'))).toBe('proxy-id-1');
  });

  it('ignores an id sent by anyone else', () => {
    expect(generate(fakeRequest('203.0.113.9', 'forged'))).toMatch(/^req_[0-9a-f]{32}$/);
  });

  it('ignores an unsafe id even from a trusted proxy', () => {
    expect(generate(fakeRequest('10.1.2.3', 'bad id\nwith newline'))).toMatch(/^req_/);
  });

  it('makes a new id when none is sent', () => {
    expect(generate(fakeRequest('10.1.2.3'))).toMatch(/^req_/);
  });
});

describe('createProxyTrust', () => {
  it('trusts nobody when the list is empty', () => {
    expect(createProxyTrust([])('127.0.0.1')).toBe(false);
  });

  it('matches single addresses and IPv6 networks', () => {
    const isTrusted = createProxyTrust(['127.0.0.1', 'fd00::/8']);

    expect(isTrusted('127.0.0.1')).toBe(true);
    expect(isTrusted('fd12::1')).toBe(true);
    expect(isTrusted('127.0.0.2')).toBe(false);
    expect(isTrusted(undefined)).toBe(false);
  });
});
