/**
 * Error tracking on the website (P8-PL-08, P8-FE-08, FE-0032): the browser tracker started only with the
 * visitor's consent, and the one function every error boundary and the API client report through. The
 * server's tracker starts in `instrumentation.ts`.
 */
export { BrowserErrorMonitoring } from './components/browser-error-monitoring';
export { isBrowserMonitoringAllowed } from './lib/monitoring-gate';
export { digestTagOf, reportError, type ErrorSource } from './lib/report-error';
