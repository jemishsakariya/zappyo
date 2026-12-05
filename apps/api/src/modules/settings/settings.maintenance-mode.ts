/**
 * Maintenance mode (kyp/frontend/routing-and-rendering.md section 8). While it is on, every visitor API
 * route answers `503 MAINTENANCE_MODE` with `Retry-After`. The admin API, `/v1/settings` (the website reads
 * the maintenance message there) and the health checks keep working. When the settings cannot be read
 * (database down), requests go through: the maintenance check never makes an outage worse.
 */
import type { PublicSettings } from '@zappyo/validation';

import { ServiceUnavailableError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';

/** True for the visitor API routes maintenance mode closes. */
export function isClosedDuringMaintenance(url: string): boolean {
  const [path = ''] = url.split('?', 1);
  if (!path.startsWith('/v1/')) {
    return false;
  }
  const isAdmin = path === '/v1/admin' || path.startsWith('/v1/admin/');
  return !isAdmin && path !== '/v1/settings';
}

export function registerMaintenanceMode(
  app: ZappyoApp,
  { readSettings }: { readSettings: () => Promise<PublicSettings> },
): void {
  app.addHook('onRequest', async (request) => {
    if (!isClosedDuringMaintenance(request.url)) {
      return;
    }
    let maintenance: PublicSettings['maintenance'];
    try {
      ({ maintenance } = await readSettings());
    } catch (error) {
      // Failing to read the settings must not close the site: the route answers as it can.
      request.log.warn(
        { err: error },
        'could not read maintenance mode; letting the request through',
      );
      return;
    }
    if (maintenance.isEnabled) {
      throw new ServiceUnavailableError('MAINTENANCE_MODE', maintenance.message, {
        retryAfterSeconds: maintenance.retryAfterSeconds,
      });
    }
  });
}
