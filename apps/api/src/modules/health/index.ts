import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerHealthRoutes } from './health.routes.js';

/** The health module. `/health/ready` joins when the database, Redis and storage clients exist. */
export function healthModule(app: ZappyoApp): void {
  registerHealthRoutes(app);
}
