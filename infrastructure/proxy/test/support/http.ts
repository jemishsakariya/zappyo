/**
 * One request to the test proxy with a chosen Host header. `fetch` cannot set Host, and the game hosts
 * (`*.games.localhost`) do not resolve outside a browser, so this uses `node:http` against 127.0.0.1.
 */
import type { LookupFunction } from 'node:net';
import { request as httpRequest, type IncomingHttpHeaders, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';

export interface ProxyResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export function requestHost(
  origin: string,
  host: string,
  path: string,
  { method = 'GET', headers = {} }: { method?: string; headers?: Record<string, string> } = {},
): Promise<ProxyResponse> {
  const url = new URL(origin);
  return send(url.protocol, {
    host: url.hostname,
    port: url.port,
    path,
    method,
    headers: { ...headers, host },
  });
}

/**
 * Where to open the connection instead of the URL's own address, like curl's `--connect-to`: the
 * `<address>:<port>` of a proxy that answers for the URL's host. The URL's host name is still sent as the
 * Host header and as the TLS server name, and its certificate is still checked.
 */
export type ConnectTo = { address: string; port: number };

/** `127.0.0.1:18443` → `{ address, port }`; `undefined` for an empty value. */
export function parseConnectTo(value: string | undefined): ConnectTo | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const match = /^(.+):(\d+)$/.exec(value);
  if (match?.[1] === undefined || match[2] === undefined) {
    throw new Error(`Expected <address>:<port>, got "${value}".`);
  }
  return { address: match[1], port: Number(match[2]) };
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

/**
 * A `GET` of a full URL, optionally with another Host header or another address to connect to. The body is
 * returned exactly as it arrived: nothing is decompressed, so a test can compare it with the stored bytes.
 */
export function getRaw(
  {
    url,
    host,
    connectTo,
  }: { url: string; host?: string | undefined; connectTo?: ConnectTo | undefined },
  headers: Record<string, string> = {},
): Promise<ProxyResponse> {
  const target = new URL(url);
  return send(target.protocol, {
    host: target.hostname,
    port: connectTo === undefined ? target.port : connectTo.port,
    path: `${target.pathname}${target.search}`,
    method: 'GET',
    headers: host === undefined ? headers : { ...headers, host },
    ...(connectTo === undefined ? {} : { lookup: fixedLookup(connectTo.address) }),
  });
}

function send(protocol: string, options: RequestOptions): Promise<ProxyResponse> {
  const request = protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const outgoing = request(options, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () =>
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks),
        }),
      );
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}
