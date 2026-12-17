/** The security module: the website's CSP violation reports (P8-FE-07, decision 0031 section 3). */
import type { ErrorMonitor } from '@zappyo/monitoring';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerCspReportRoutes } from './csp-reports.routes.js';
import { createCspReportsService } from './csp-reports.service.js';

export { CSP_VIOLATION_EVENT } from './csp-reports.service.js';

export interface SecurityModuleDependencies {
  /** Reports from any other site's pages are dropped. */
  webOrigin: string;
  monitor: ErrorMonitor;
}

export function securityModule(app: ZappyoApp, dependencies: SecurityModuleDependencies): void {
  registerCspReportRoutes(app, { service: createCspReportsService(dependencies) });
}
