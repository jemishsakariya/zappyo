/** `GET /internal/health`: the admin panel process is up (for Docker and the proxy). Never cached. */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } });
}
