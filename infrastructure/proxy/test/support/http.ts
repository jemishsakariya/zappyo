/**
 * One request to the test proxy with a chosen Host header. `fetch` cannot set Host, and the game hosts
 * (`*.games.localhost`) do not resolve outside a browser, so this uses `node:http` against 127.0.0.1.
 */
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
 * A `GET` of a full URL, optionally with another Host header. The body is returned exactly as it arrived:
 * nothing is decompressed, so a test can compare it with the stored bytes.
 */
export function getRaw(
  { url, host }: { url: string; host?: string | undefined },
  headers: Record<string, string> = {},
): Promise<ProxyResponse> {
  const target = new URL(url);
  return send(target.protocol, {
    host: target.hostname,
    port: target.port,
    path: `${target.pathname}${target.search}`,
    method: 'GET',
    headers: host === undefined ? headers : { ...headers, host },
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
