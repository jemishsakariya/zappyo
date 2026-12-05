/**
 * What the API knows about the admin behind a request, once the session cookie has been checked. The
 * admin-auth module creates and checks sessions; everything else only reads `request.adminSession`.
 */
import type { AdminSessionState, PermissionKey } from '@zappyo/validation';

export interface AdminSessionContext {
  readonly sessionId: string;
  readonly adminUserId: string;
  readonly email: string;
  readonly displayName: string;
  readonly state: AdminSessionState;
  readonly roles: ReadonlyArray<{ readonly key: string; readonly name: string }>;
  readonly permissions: readonly PermissionKey[];
  /** SHA-256 of the session's CSRF token (P1-BE-13). */
  readonly csrfTokenHash: string;
  readonly expiresAt: Date;
}

export interface AdminSessionAuthenticator {
  /** The session for a raw cookie token, or `null` when it is unknown, ended, expired or its admin is disabled. */
  authenticate(token: string): Promise<AdminSessionContext | null>;
}
