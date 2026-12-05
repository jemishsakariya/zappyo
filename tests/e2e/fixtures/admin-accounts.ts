/**
 * Test admins for the end-to-end scenarios. They are the admin panel's own helpers
 * (`apps/admin/tests/support/`, kyp/adminpanel/testing.md section 2), used here unchanged so there is one
 * way to make a test admin: a row and an invite in PostgreSQL as the seed writes them, then the password
 * and two-factor set through the real API.
 */
export {
  createTestAdmin,
  resetSignInLimits,
  signInThroughApi,
  upcomingTotpCode,
  type TestAdmin,
  type TestAdminOptions,
} from '@admin-tests/admin-accounts';
export {
  ADMIN_TEST_ORIGIN,
  ADMIN_TEST_PORT,
  API_TEST_PORT,
  API_TEST_URL,
} from '@admin-tests/test-servers';
