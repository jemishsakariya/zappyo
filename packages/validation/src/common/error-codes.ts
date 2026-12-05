/**
 * Every error `code` the API can return (kyp/api-design.md section 4). The website and the admin panel
 * switch on these, never on the message. Add a code here before using it in the API.
 */
export const ERROR_CODES = [
  // 400
  'VALIDATION_ERROR',
  // 401
  'UNAUTHENTICATED',
  'TOTP_REQUIRED',
  'INVALID_CREDENTIALS',
  // 403
  'FORBIDDEN',
  'CSRF_FAILED',
  // 404
  'NOT_FOUND',
  'ROUTE_NOT_FOUND',
  // 409
  'ALREADY_EXISTS',
  'STALE_UPDATE',
  'SLUG_TAKEN',
  'INVALID_STATE_TRANSITION',
  // 413
  'PAYLOAD_TOO_LARGE',
  'UPLOAD_TOO_LARGE',
  // 422
  'BUSINESS_RULE_FAILED',
  // 429
  'RATE_LIMITED',
  // 500
  'INTERNAL_ERROR',
  // 503
  'SERVICE_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'MAINTENANCE_MODE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
