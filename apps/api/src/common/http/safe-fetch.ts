/**
 * The one way the API requests an address an admin typed in (kyp/backend/security.md section 10, SSRF):
 *
 * - `https://` only, no user name or password in the address, the default port only.
 * - The host must pass the caller's allow check (the trusted external domains list).
 * - Every address the host resolves to must be public: private, loopback, link-local, carrier-grade NAT,
 *   multicast, documentation and other special ranges are refused. The check runs inside the connection's
 *   own DNS lookup, so the address checked is the address connected to (no second lookup to trick).
 * - Redirects are followed by hand, at most `maxRedirects`, and each new address passes every rule again.
 * - One deadline covers the whole request, redirects included.
 * - Only the status and headers are read. The body is dropped unread, so its size cannot matter.
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import type { IncomingHttpHeaders } from 'node:http';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

import type { ExternalCheckFailure } from '@zappyo/validation';

/** A generic client name: the sites we check learn nothing about who runs the check. */
const USER_AGENT = 'ZappyoEmbedCheck/1.0';
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Address ranges that are never "the internet" (IANA special-purpose registries). Two lists: Node checks
 * an IPv4 address against IPv4-mapped IPv6 rules too, so one list with `::ffff:0:0/96` would refuse all of
 * IPv4.
 */
const NOT_PUBLIC_IPV4 = new BlockList();
const NOT_PUBLIC_IPV6 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  NOT_PUBLIC_IPV4.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  // IPv4-mapped, NAT64 and the 6to4 and Teredo tunnels can all carry a private IPv4 address.
  ['::ffff:0:0', 96],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  NOT_PUBLIC_IPV6.addSubnet(network, prefix, 'ipv6');
}

/** True for an address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) {
    return false;
  }
  return family === 4
    ? !NOT_PUBLIC_IPV4.check(address, 'ipv4')
    : !NOT_PUBLIC_IPV6.check(address, 'ipv6');
}

export interface SafeFetchOptions {
  /** Whether the host may be requested at all, for example "is it on the trusted list". */
  isAllowedHost(host: string): boolean;
  timeoutMs: number;
  maxRedirects: number;
  /** Tests only: resolve names their own way. */
  lookup?: (
    hostname: string,
    callback: (error: Error | null, addresses: LookupAddress[]) => void,
  ) => void;
  /** Tests only: accept their local server's address. */
  isAddressAllowed?: (address: string) => boolean;
  /** Tests only: the certificate authority of their local server. */
  ca?: string;
  /** Tests only: the port their local server listens on. The address itself must still use 443. */
  connectPort?: number;
}

export type SafeFetchResult =
  | { ok: true; url: URL; status: number; headers: IncomingHttpHeaders }
  | { ok: false; failure: ExternalCheckFailure; message: string };

class RefusedAddressError extends Error {
  constructor(readonly address: string) {
    super(`The address ${address} is not on the public internet.`);
    this.name = 'RefusedAddressError';
  }
}

function fail(failure: ExternalCheckFailure, message: string): SafeFetchResult {
  return { ok: false, failure, message };
}

/** The host as compared with the allow list: lowercase, without a final dot or IPv6 brackets. */
export function hostOf(url: URL): string {
  return url.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^\[(.*)\]$/, '$1');
}

/** The rules a URL must pass before anything is requested; `null` when it passes. */
export function checkTarget(
  url: URL,
  options: Pick<SafeFetchOptions, 'isAllowedHost' | 'isAddressAllowed'>,
): SafeFetchResult | null {
  if (url.protocol !== 'https:') {
    return fail('NOT_HTTPS', 'The address must start with https://.');
  }
  if (url.username !== '' || url.password !== '') {
    return fail('NOT_HTTPS', 'The address must not contain a user name or password.');
  }
  if (url.port !== '' && url.port !== '443') {
    return fail('NOT_HTTPS', 'The address must use the standard https port.');
  }
  const host = hostOf(url);
  if (isIP(host) !== 0) {
    const allowed = options.isAddressAllowed ?? isPublicAddress;
    if (!allowed(host)) {
      return fail('PRIVATE_ADDRESS', 'The address points to a private or reserved network.');
    }
  }
  if (!options.isAllowedHost(host)) {
    return fail('DOMAIN_NOT_ALLOWED', `${host} is not on the trusted external domains list.`);
  }
  return null;
}

/**
 * A DNS lookup for the connection that refuses the whole name if any of its addresses is not allowed.
 * Exported for its tests: Node asks for one family or the single-address form only in some set-ups.
 */
export function guardedLookup(options: SafeFetchOptions): LookupFunction {
  const allowed = options.isAddressAllowed ?? isPublicAddress;
  const resolve =
    options.lookup ??
    ((hostname, callback) => {
      dnsLookup(hostname, { all: true, verbatim: true }, callback);
    });
  return (hostname, lookupOptions, callback) => {
    resolve(hostname, (error, addresses) => {
      if (error !== null) {
        callback(error, '', 4);
        return;
      }
      const refused = addresses.find((entry) => !allowed(entry.address));
      if (refused !== undefined) {
        callback(new RefusedAddressError(refused.address), '', 4);
        return;
      }
      const usable = addresses.filter(
        (entry) =>
          lookupOptions.family === undefined ||
          lookupOptions.family === 0 ||
          entry.family === lookupOptions.family,
      );
      const [first] = usable;
      if (first === undefined) {
        callback(
          Object.assign(new Error(`No address for ${hostname}.`), { code: 'ENOTFOUND' }),
          '',
          4,
        );
        return;
      }
      if (lookupOptions.all === true) {
        // The `all` form passes the whole list where the single form passes one address.
        Reflect.apply(callback, undefined, [null, usable]);
        return;
      }
      callback(null, first.address, first.family);
    });
  };
}

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
}

function requestOnce(url: URL, options: SafeFetchOptions, signal: AbortSignal): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      {
        method: 'GET',
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
        lookup: guardedLookup(options),
        signal,
        agent: false,
        ...(options.ca === undefined ? {} : { ca: options.ca }),
        ...(options.connectPort === undefined ? {} : { port: options.connectPort }),
      },
      (response) => {
        resolve({ status: response.statusCode ?? 0, headers: response.headers });
        // Only the status and headers matter; the body is never read.
        response.destroy();
      },
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}

function errorCodeOf(error: unknown): string | undefined {
  const code: unknown =
    typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined;
  return typeof code === 'string' ? code : undefined;
}

/** Turns a failed request into the message an admin reads. */
function unreachable(
  error: unknown,
  url: URL,
  options: SafeFetchOptions,
  signal: AbortSignal,
): SafeFetchResult {
  if (error instanceof RefusedAddressError) {
    return fail('PRIVATE_ADDRESS', `${hostOf(url)} points to a private or reserved network.`);
  }
  if (signal.aborted) {
    return fail(
      'UNREACHABLE',
      `${hostOf(url)} did not answer within ${String(Math.round(options.timeoutMs / 1000))} seconds.`,
    );
  }
  const code = errorCodeOf(error);
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return fail('UNREACHABLE', `The domain ${hostOf(url)} could not be found.`);
  }
  if (code?.startsWith('ERR_TLS') === true || code?.includes('CERT') === true) {
    return fail('UNREACHABLE', `A secure connection to ${hostOf(url)} could not be made.`);
  }
  return fail('UNREACHABLE', `${hostOf(url)} could not be reached.`);
}

/** Requests `address` under the rules above and answers with the final status and headers. */
export async function safeFetch(
  address: string,
  options: SafeFetchOptions,
): Promise<SafeFetchResult> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return fail('NOT_HTTPS', 'This is not a valid address.');
  }
  const signal = AbortSignal.timeout(options.timeoutMs);
  for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
    const refused = checkTarget(url, options);
    if (refused !== null) {
      return refused;
    }
    let answer: Answer;
    try {
      answer = await requestOnce(url, options, signal);
    } catch (error) {
      return unreachable(error, url, options, signal);
    }
    const location = answer.headers.location;
    if (!REDIRECT_STATUSES.has(answer.status) || location === undefined) {
      return { ok: true, url, status: answer.status, headers: answer.headers };
    }
    try {
      url = new URL(location, url);
    } catch {
      return fail('BAD_STATUS', 'The page redirects to an address that is not valid.');
    }
  }
  return fail(
    'TOO_MANY_REDIRECTS',
    `The page redirects more than ${String(options.maxRedirects)} times.`,
  );
}
