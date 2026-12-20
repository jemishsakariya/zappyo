export { createDatabaseClient, type DatabaseClient, type DatabaseClientOptions } from './client.js';
export {
  isDatabaseUnavailableError,
  isRecordNotFoundError,
  isUniqueConstraintError,
} from './errors.js';
export { runInTransaction, type Transaction, type TransactionOptions } from './transaction.js';
export { sql, Sql } from './sql.js';
export { jsonColumnValue, NotJsonError, type JsonObject } from './json.js';
export {
  APP_DATABASE_ROLE,
  APP_SCHEMAS,
  AppRoleSetupError,
  appRoleStatements,
  OWNER_RIGHTS_FUNCTIONS,
  setUpAppDatabaseRole,
  type AppRoleReport,
  type AppRoleSettings,
  type AppRoleTarget,
} from './app-role/app-role.js';
export { PasswordVerifierError, scramSha256Verifier } from './app-role/scram-verifier.js';
