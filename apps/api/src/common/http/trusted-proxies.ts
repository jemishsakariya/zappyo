import { BlockList, isIP } from 'node:net';

/** "::ffff:10.0.0.1" (an IPv4 address seen through an IPv6 socket) → "10.0.0.1". */
function unwrapMappedIpv4(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  return mapped?.[1] ?? address;
}

/**
 * Build a check that says whether a connection comes from one of our own proxies.
 * Entries are IP addresses or CIDR networks, already validated by the config module.
 */
export function createProxyTrust(
  entries: readonly string[],
): (address: string | undefined) => boolean {
  const list = new BlockList();
  for (const entry of entries) {
    const [address = '', prefix] = entry.split('/');
    const family = isIP(address) === 6 ? 'ipv6' : 'ipv4';
    if (prefix === undefined) {
      list.addAddress(address, family);
    } else {
      list.addSubnet(address, Number(prefix), family);
    }
  }

  return (address) => {
    if (address === undefined || entries.length === 0) {
      return false;
    }
    const plain = unwrapMappedIpv4(address);
    const family = isIP(plain);
    if (family === 0) {
      return false;
    }
    return list.check(plain, family === 6 ? 'ipv6' : 'ipv4');
  };
}
