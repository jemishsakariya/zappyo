/**
 * Plain HTTPS requests as a browser or an attacker on the internet would send them, with two test needs
 * `fetch` does not cover: connecting to another address while keeping the host name (OutsideTarget's
 * `connectTo`), and reading every response header and status exactly as sent, with no redirects
 * followed. TLS certificates are always checked: the production-stack check passes its test authority
 * with NODE_EXTRA_CA_CERTS.
 */
import type { IncomingHttpHeaders } from 'node:http';
import { request } from 'node:https';
import type { LookupFunction } from 'node:net';
import { connect } from 'node:tls';

import type { OutsideTarget } from '../config/target.js';

export interface HttpAnswer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
  /** The `name=value` pairs of every Set-Cookie header, for the next request's Cookie header. */
  cookies: string[];
}

export interface HttpRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

/** A DNS lookup that answers every name with one fixed IPv4 address. */
function fixedLookup(address: string): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all === true) {
      callback(null, [{ address, family: 4 }]);
      return;
    }
    callback(null, address, 4);
  };
}

/** The `name=value` part of each Set-Cookie header. */
export function cookiePairsOf(setCookie: readonly string[] | undefined): string[] {
  return (setCookie ?? [])
    .map((line) => line.split(';')[0]?.trim() ?? '')
    .filter((pair) => pair.includes('='));
}

/** Send one request to `https://<host><path>`. */
export function send(
  target: Pick<OutsideTarget, 'connectTo'>,
  host: string,
  path: string,
  { method = 'GET', headers = {}, body }: HttpRequest = {},
): Promise<HttpAnswer> {
  const { connectTo } = target;
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host,
        // The TLS server name is always the host connected for, even when a test sends another Host header.
        servername: host,
        port: connectTo?.port ?? 443,
        path,
        method,
        headers: {
          'user-agent': 'zappyo-outside-access-check',
          ...(body === undefined ? {} : { 'content-length': String(Buffer.byteLength(body)) }),
          ...headers,
        },
        ...(connectTo === undefined ? {} : { lookup: fixedLookup(connectTo.address) }),
        agent: false,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
            cookies: cookiePairsOf(response.headers['set-cookie']),
          }),
        );
      },
    );
    outgoing.setTimeout(20_000, () => outgoing.destroy(new Error(`No answer from ${host}${path}`)));
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

/** Whether a TLS handshake for `serverName` is refused (the proxy shows no certificate to unknown names). */
export function tlsHandshakeIsRefused(
  target: Pick<OutsideTarget, 'connectTo'>,
  serverName: string,
): Promise<boolean> {
  const { connectTo } = target;
  return new Promise((resolve) => {
    const socket = connect({
      host: connectTo?.address ?? serverName,
      port: connectTo?.port ?? 443,
      servername: serverName,
    });
    socket.setTimeout(10_000, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('secureConnect', () => {
      socket.end();
      resolve(false);
    });
    socket.on('error', () => resolve(true));
  });
}
