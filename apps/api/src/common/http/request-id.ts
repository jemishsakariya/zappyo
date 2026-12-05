/**
 * Request ids (kyp/backend/conventions.md section 7). Every request gets one; it is returned in the
 * `X-Request-Id` header, written in every log line and put in every error body.
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

/** What we accept from a proxy: short, and only characters that are safe in logs and headers. */
const INCOMING_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

/** The parts of Node's request the generator reads. A real `IncomingMessage` fits. */
type RequestLike = Pick<IncomingMessage, 'headers'> & {
  socket: { remoteAddress?: string | undefined };
};

export function createRequestId(): string {
  return `req_${randomUUID().replaceAll('-', '')}`;
}

/**
 * Fastify's `genReqId`: reuse the proxy's id when the connection comes from a trusted proxy and the id
 * looks safe; otherwise make a new one. An id sent by anyone else is ignored, so it cannot be forged.
 */
export function createRequestIdGenerator(
  isTrustedProxy: (address: string | undefined) => boolean,
): (request: RequestLike) => string {
  return (request) => {
    const incoming = request.headers[REQUEST_ID_HEADER];
    if (
      typeof incoming === 'string' &&
      INCOMING_ID_PATTERN.test(incoming) &&
      isTrustedProxy(request.socket.remoteAddress)
    ) {
      return incoming;
    }
    return createRequestId();
  };
}
