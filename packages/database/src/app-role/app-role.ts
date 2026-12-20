/**
 * The database role the API and the worker connect as (P8-BE-17, decision BE-0044). `zappyo_app` reads and
 * writes rows but cannot change the schema: no `CREATE`, `ALTER`, `DROP` or `TRUNCATE`, and it owns
 * nothing. The owner, the migration step's user, runs `setUpAppDatabaseRole()` after every
 * `prisma migrate deploy`; it creates the role or brings it back to exactly these rights, so it is safe to
 * repeat. Development and the test databases keep using the owner alone.
 */
import pg from 'pg';

import { scramSha256Verifier } from './scram-verifier.js';

/** The role of the API and the worker in production (docker-compose.prod.yml). */
export const APP_DATABASE_ROLE = 'zappyo_app';

/** Every schema the migrations create objects in; an integration test checks there is no other. */
export const APP_SCHEMAS = ['public', 'analytics'] as const;

/** Prisma's migration history: the owner's alone, the app role may not even read it. */
const MIGRATION_HISTORY_TABLE = 'public._prisma_migrations';

/**
 * The functions that change the schema for the app: the worker makes and drops the day partitions of the
 * raw analytics events (BE-0032), which only the owner of the table may do. They run with their owner's
 * rights (`SECURITY DEFINER`) and a fixed search path, and only the owner and the app role may call them.
 * A migration that replaces one of them resets those settings; the next run of this setup puts them back.
 */
export const OWNER_RIGHTS_FUNCTIONS = [
  'analytics.create_event_partitions(date, integer)',
  'analytics.drop_event_partition(date)',
] as const;

/** Two setups at once (two deploys) wait for each other instead of failing on a half-made role. */
const SETUP_LOCK_NAME = 'zappyo:app-database-role';
/** A deploy waits this long for a lock (a long query of the running app) before it stops with an error. */
const LOCK_TIMEOUT = '30s';

/** A plain role name, so it is the same quoted and unquoted. */
const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/** Thrown when the role cannot be set up; the message never holds the password. */
export class AppRoleSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppRoleSetupError';
  }
}

/** What `appRoleStatements` needs to know about the database it runs on. */
export interface AppRoleTarget {
  role: string;
  /** The user running the setup: the owner of every table, whose future tables the app role may use. */
  owner: string;
  database: string;
  passwordVerifier: string;
  roleExists: boolean;
}

/** The statements that create or update the role and give it its rights, in order, for one transaction. */
export function appRoleStatements(target: AppRoleTarget): string[] {
  const role = pg.escapeIdentifier(target.role);
  const owner = pg.escapeIdentifier(target.owner);
  const attributes =
    'LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS ' +
    `PASSWORD ${pg.escapeLiteral(target.passwordVerifier)}`;
  return [
    `${target.roleExists ? 'ALTER' : 'CREATE'} ROLE ${role} WITH ${attributes}`,
    `GRANT CONNECT, TEMPORARY ON DATABASE ${pg.escapeIdentifier(target.database)} TO ${role}`,
    ...APP_SCHEMAS.flatMap((schema) => schemaStatements(pg.escapeIdentifier(schema), role, owner)),
    `REVOKE ALL ON TABLE ${MIGRATION_HISTORY_TABLE} FROM ${role}`,
    ...OWNER_RIGHTS_FUNCTIONS.flatMap((routine) => [
      `ALTER FUNCTION ${routine} SECURITY DEFINER SET search_path = pg_catalog, pg_temp`,
      `REVOKE EXECUTE ON FUNCTION ${routine} FROM PUBLIC`,
      `GRANT EXECUTE ON FUNCTION ${routine} TO ${role}`,
    ]),
  ];
}

/**
 * One schema: use it but create nothing in it; rows of every table, every sequence and every function, now
 * and (default privileges) for what the owner adds later. Each `REVOKE ALL` first takes back a right granted
 * by hand, so the role always ends with exactly these.
 */
function schemaStatements(schema: string, role: string, owner: string): string[] {
  const later = `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA ${schema}`;
  return [
    `REVOKE CREATE ON SCHEMA ${schema} FROM PUBLIC`,
    `REVOKE ALL ON SCHEMA ${schema} FROM ${role}`,
    `GRANT USAGE ON SCHEMA ${schema} TO ${role}`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${role}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${role}`,
    `REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${role}`,
    `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${schema} TO ${role}`,
    `GRANT EXECUTE ON ALL ROUTINES IN SCHEMA ${schema} TO ${role}`,
    `${later} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`,
    `${later} GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${role}`,
    `${later} GRANT EXECUTE ON ROUTINES TO ${role}`,
  ];
}

/** The role to set up and its password (from `POSTGRES_APP_PASSWORD`). */
export interface AppRoleSettings {
  password: string;
  /** `zappyo_app` unless given (the tests use their own names, as roles belong to the whole server). */
  role?: string;
}

/** What the setup did. */
export interface AppRoleReport {
  role: string;
  created: boolean;
}

/**
 * Create or update the app role on the database at `ownerDatabaseUrl`, in one transaction. Connect as the
 * owner: the user that ran the migrations.
 */
export async function setUpAppDatabaseRole(
  ownerDatabaseUrl: string,
  settings: AppRoleSettings,
): Promise<AppRoleReport> {
  const role = settings.role ?? APP_DATABASE_ROLE;
  if (!ROLE_NAME.test(role)) {
    throw new AppRoleSetupError(`"${role}" is not a plain role name (a-z, 0-9 and "_").`);
  }
  const passwordVerifier = scramSha256Verifier(settings.password);
  const client = new pg.Client({ connectionString: ownerDatabaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const report = await setUpInTransaction(client, role, passwordVerifier);
    await client.query('COMMIT');
    return report;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

async function setUpInTransaction(
  client: pg.Client,
  role: string,
  passwordVerifier: string,
): Promise<AppRoleReport> {
  await client.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [SETUP_LOCK_NAME]);
  const { rows } = await client.query<{ owner: string; database: string; role_exists: boolean }>(
    `SELECT current_user AS owner, current_database() AS database,
            EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS role_exists`,
    [role],
  );
  const [facts] = rows;
  if (facts === undefined) {
    throw new AppRoleSetupError('The database did not say who is connected.');
  }
  if (facts.owner === role) {
    throw new AppRoleSetupError(
      `The setup is connected as "${role}" itself; run it as the owner that ran the migrations.`,
    );
  }
  const statements = appRoleStatements({
    role,
    owner: facts.owner,
    database: facts.database,
    passwordVerifier,
    roleExists: facts.role_exists,
  });
  for (const statement of statements) {
    await client.query(statement);
  }
  await refuseInheritedRights(client, role);
  return { role, created: !facts.role_exists };
}

/** A role the app role belongs to would lend it that role's rights (the owner's, say): stop the deploy. */
async function refuseInheritedRights(client: pg.Client, role: string): Promise<void> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT granted.rolname AS name
       FROM pg_auth_members AS membership
       JOIN pg_roles AS granted ON granted.oid = membership.roleid
       JOIN pg_roles AS member ON member.oid = membership.member
      WHERE member.rolname = $1
      ORDER BY 1`,
    [role],
  );
  if (rows.length > 0) {
    const names = rows.map((row) => row.name).join(', ');
    throw new AppRoleSetupError(
      `"${role}" is a member of ${names}, so it has their rights too. Remove that with ` +
        `REVOKE <role> FROM ${role} as the owner, then run the setup again.`,
    );
  }
}
