/**
 * The proxy's list of Cloudflare's addresses (infrastructure/proxy/production/cloudflare-ips.conf), built
 * from Cloudflare's published lists (https://www.cloudflare.com/ips-v4 and /ips-v6). Only these addresses
 * may name the visitor in CF-Connecting-IP.
 */
import { isIPv4, isIPv6 } from 'node:net';

export const CLOUDFLARE_IPV4_URL = 'https://www.cloudflare.com/ips-v4';
export const CLOUDFLARE_IPV6_URL = 'https://www.cloudflare.com/ips-v6';

/** The ranges in one published list: one CIDR per line. Throws on anything else. */
export function parseRanges(text: string, family: 4 | 6): string[] {
  const ranges = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  for (const range of ranges) {
    const [address = '', bits = '', extra] = range.split('/');
    const maxBits = family === 4 ? 32 : 128;
    const validAddress = family === 4 ? isIPv4(address) : isIPv6(address);
    if (
      extra !== undefined ||
      !validAddress ||
      !/^\d+$/.test(bits) ||
      Number(bits) < 8 ||
      Number(bits) > maxBits
    ) {
      throw new Error(`"${range}" is not an IPv${String(family)} range.`);
    }
  }
  if (ranges.length === 0) {
    throw new Error(`The IPv${String(family)} list is empty.`);
  }
  return ranges;
}

/** The include file, dated so a reader knows how fresh it is. */
export function cloudflareIpsConf(
  ipv4: readonly string[],
  ipv6: readonly string[],
  date: string,
): string {
  const lines = (ranges: readonly string[]): string =>
    ranges.map((range) => `set_real_ip_from ${range};`).join('\n');
  return `# Cloudflare's published address ranges (https://www.cloudflare.com/ips/). Only requests from these
# addresses may name the visitor's address in CF-Connecting-IP (nginx.conf).
#
# Fetched from ${CLOUDFLARE_IPV4_URL} and ${CLOUDFLARE_IPV6_URL} on ${date} by
# \`pnpm proxy:cloudflare-ips\`. Run it again from time to time, then reload the proxy
# (kyp/deployment.md section 4).

# IPv4
${lines(ipv4)}

# IPv6
${lines(ipv6)}
`;
}
