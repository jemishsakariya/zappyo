/**
 * Refreshes the proxy's list of Cloudflare's addresses (infrastructure/proxy/production/cloudflare-ips.conf)
 * from Cloudflare's published lists. Review the change, commit it, and reload the proxy on the servers.
 *
 * Usage: pnpm proxy:cloudflare-ips
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  CLOUDFLARE_IPV4_URL,
  CLOUDFLARE_IPV6_URL,
  cloudflareIpsConf,
  parseRanges,
} from './src/proxy/cloudflare-ips.js';

const TARGET = path.resolve(
  import.meta.dirname,
  '../infrastructure/proxy/production/cloudflare-ips.conf',
);

async function download(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    throw new Error(`${url} answered ${String(response.status)}.`);
  }
  return response.text();
}

const ipv4 = parseRanges(await download(CLOUDFLARE_IPV4_URL), 4);
const ipv6 = parseRanges(await download(CLOUDFLARE_IPV6_URL), 6);
writeFileSync(TARGET, cloudflareIpsConf(ipv4, ipv6, new Date().toISOString().slice(0, 10)));
process.stdout.write(
  `Wrote ${String(ipv4.length)} IPv4 and ${String(ipv6.length)} IPv6 ranges to ${path.relative(process.cwd(), TARGET)}.\n`,
);
