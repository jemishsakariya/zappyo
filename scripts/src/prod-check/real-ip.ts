/**
 * The visitor-address check (decision 0031, kyp/deployment.md section 4). The API counts login attempts
 * per visitor address (`player-login`: 10 per 10 minutes), so the address the proxy passes on can be seen
 * from the outside:
 *
 * 1. From an address in Cloudflare's ranges (the stand-in network), a visitor named in CF-Connecting-IP
 *    is limited after 10 attempts, and another visitor named there is not: the proxy believes Cloudflare.
 * 2. From any other address (a client container on the stack's edge network), CF-Connecting-IP changes
 *    nothing: after 10 attempts from that address, every named visitor is limited, because the proxy
 *    ignored the header and the API counts the sender.
 *
 * Each attempt uses a new made-up email, so only the per-address limit can answer 429.
 */

/** The made-up visitors (TEST-NET-2 addresses, which never appear on the internet). */
export const VISITORS = {
  first: '198.51.100.7',
  second: '198.51.100.8',
  spoofed: '198.51.100.9',
  spoofedAgain: '198.51.100.10',
} as const;

export const LOGIN_LIMIT = 10;

/**
 * Node code for one batch of login attempts, run with `node --input-type=module -e` in a client container
 * (the API image, which has Node). Arguments: connect address, port, host, visitor address, count.
 * Prints the status codes as JSON. Certificates are checked against NODE_EXTRA_CA_CERTS.
 */
export const LOGIN_ATTEMPTS_SCRIPT = `
import { request } from 'node:https';
import { randomBytes } from 'node:crypto';
const [address, port, host, visitor, count] = process.argv.slice(1);
const statuses = [];
for (let index = 0; index < Number(count); index += 1) {
  const body = JSON.stringify({ email: 'nobody-' + randomBytes(6).toString('hex') + '@example.com', password: 'not-the-password' });
  statuses.push(await new Promise((resolve, reject) => {
    const outgoing = request({
      host, port: Number(port), path: '/api/v1/auth/login', method: 'POST', agent: false,
      lookup: (_name, options, callback) => options.all ? callback(null, [{ address, family: 4 }]) : callback(null, address, 4),
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), origin: 'https://' + host, 'cf-connecting-ip': visitor },
    }, (response) => { response.resume(); response.on('end', () => resolve(response.statusCode)); });
    outgoing.on('error', reject);
    outgoing.end(body);
  }));
}
process.stdout.write(JSON.stringify(statuses));
`;

export interface RealIpObservations {
  /** From the Cloudflare stand-in, LOGIN_LIMIT + 1 attempts as the first visitor. */
  cloudflareFirst: number[];
  /** Then one attempt as the second visitor. */
  cloudflareSecond: number[];
  /** From the edge network (not Cloudflare), LOGIN_LIMIT + 1 attempts naming a visitor. */
  directSpoofed: number[];
  /** Then one attempt naming another visitor. */
  directSpoofedAgain: number[];
}

function limitedOnlyAtTheEnd(statuses: readonly number[]): boolean {
  const last = statuses.at(-1);
  return (
    statuses.length === LOGIN_LIMIT + 1 &&
    statuses.slice(0, LOGIN_LIMIT).every((status) => status === 401) &&
    last === 429
  );
}

/** Every way the observations differ from what the rules above expect; empty when they hold. */
export function realIpProblems(observed: RealIpObservations): string[] {
  const problems: string[] = [];
  if (!limitedOnlyAtTheEnd(observed.cloudflareFirst)) {
    problems.push(
      `Through Cloudflare, one visitor was not limited after ${String(LOGIN_LIMIT)} attempts: ${observed.cloudflareFirst.join(' ')}`,
    );
  }
  if (observed.cloudflareSecond.join(' ') !== '401') {
    problems.push(
      `Through Cloudflare, a second visitor was counted with the first: ${observed.cloudflareSecond.join(' ')}`,
    );
  }
  if (!limitedOnlyAtTheEnd(observed.directSpoofed)) {
    problems.push(
      `From outside Cloudflare, the sender was not limited after ${String(LOGIN_LIMIT)} attempts: ${observed.directSpoofed.join(' ')}`,
    );
  }
  if (observed.directSpoofedAgain.join(' ') !== '429') {
    problems.push(
      `From outside Cloudflare, CF-Connecting-IP was believed: ${observed.directSpoofedAgain.join(' ')}`,
    );
  }
  return problems;
}
