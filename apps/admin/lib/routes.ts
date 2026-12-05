/*
 * Every admin route as a function (kyp/adminpanel/conventions.md section 8). Components call
 * `routes.login()` and never write a path by hand. P1-AD-12 adds the panel sections.
 */

/** Adds `?next=<path>` when there is a page to return to. */
function withNext(path: string, next: string | null | undefined): string {
  return next === null || next === undefined || next === '/'
    ? path
    : `${path}?next=${encodeURIComponent(next)}`;
}

export const routes = {
  dashboard: (): string => '/',
  login: (next?: string | null): string => withNext('/login', next),
  loginTwoFactor: (next?: string | null): string => withNext('/login/two-factor', next),
  twoFactorSetup: (next?: string | null): string => withNext('/two-factor/setup', next),
  forgotPassword: (): string => '/forgot-password',
  resetPassword: (): string => '/reset-password',
  account: (): string => '/account',
  noAccess: (): string => '/no-access',
};
