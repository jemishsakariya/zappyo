/**
 * What the request log keeps of a request (P8-BE-04, kyp/backend/security.md section 14). Fastify's own
 * version logs the client's IP address and port and the whole URL, query string included, and a query
 * string can carry a secret (the preview link's `?token=`). This one keeps the method, the path and the
 * host. The request id on every line is enough to follow one request.
 */

export interface RequestLogValue {
  method: string | undefined;
  /** The URL without its query string. */
  path: string | undefined;
  host: string | undefined;
}

function stringField(value: object, key: string): string | undefined {
  const field: unknown = Reflect.get(value, key);
  return typeof field === 'string' ? field : undefined;
}

/** The pino serializer for `req`: Fastify logs `{ req: request }` when a request arrives. */
export function requestLogValue(request: unknown): RequestLogValue {
  if (typeof request !== 'object' || request === null) {
    return { method: undefined, path: undefined, host: undefined };
  }
  const url = stringField(request, 'url');
  return {
    method: stringField(request, 'method'),
    path: url?.split('?')[0],
    host: stringField(request, 'host'),
  };
}
