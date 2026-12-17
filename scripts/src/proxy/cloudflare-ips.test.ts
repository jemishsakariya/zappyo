import { describe, expect, it } from 'vitest';

import { cloudflareIpsConf, parseRanges } from './cloudflare-ips.js';

describe('parseRanges', () => {
  it('reads one range per line, ignoring blank lines', () => {
    expect(parseRanges('173.245.48.0/20\n103.21.244.0/22\n\n', 4)).toEqual([
      '173.245.48.0/20',
      '103.21.244.0/22',
    ]);
    expect(parseRanges('2400:cb00::/32\n2a06:98c0::/29', 6)).toEqual([
      '2400:cb00::/32',
      '2a06:98c0::/29',
    ]);
  });

  it('refuses a page that is not a list of ranges', () => {
    expect(() => parseRanges('<html>blocked</html>', 4)).toThrow(/not an IPv4 range/);
    expect(() => parseRanges('2400:cb00::/32', 4)).toThrow(/not an IPv4 range/);
    expect(() => parseRanges('0.0.0.0/0', 4)).toThrow(/not an IPv4 range/);
    expect(() => parseRanges('', 6)).toThrow(/empty/);
  });
});

describe('cloudflareIpsConf', () => {
  it('writes one set_real_ip_from line per range, with the date', () => {
    const text = cloudflareIpsConf(['173.245.48.0/20'], ['2400:cb00::/32'], '2026-12-17');

    expect(text).toContain('on 2026-12-17');
    expect(text).toContain('set_real_ip_from 173.245.48.0/20;\n');
    expect(text).toContain('set_real_ip_from 2400:cb00::/32;\n');
  });
});
