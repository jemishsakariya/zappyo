/**
 * `@zappyo/migrate`: the setup step of every deploy (main.ts, run by the migrate image) and the Garage setup
 * code that `pnpm storage:bootstrap` also uses for local development and CI.
 */
export { createGarageAdminClient, GarageAdminError } from './garage/admin-client.js';
export type { FetchFunction, GarageAdminClient } from './garage/admin-client.js';
export {
  bootstrapGarage,
  describeGarageReport,
  waitForGarage,
  withTemporaryOwnerKey,
} from './garage/bootstrap.js';
export type {
  GarageBootstrapOptions,
  GarageBootstrapReport,
  GarageKeyGrant,
} from './garage/bootstrap.js';
export { originsFromList, quarantineCorsRules } from './garage/upload-cors.js';
