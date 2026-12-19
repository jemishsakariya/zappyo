import { describe, expect, it } from 'vitest';

import { appRoleStatements, OWNER_RIGHTS_FUNCTIONS } from './app-role.js';

const TARGET = {
  role: 'zappyo_app',
  owner: 'zappyo',
  database: 'zappyo',
  passwordVerifier: 'SCRAM-SHA-256$4096:c2FsdA==$c3RvcmVk:c2VydmVy',
  roleExists: false,
};

describe('appRoleStatements', () => {
  it('creates the role when it is missing and updates it when it exists', () => {
    expect(appRoleStatements(TARGET)[0]).toMatch(
      /^CREATE ROLE "zappyo_app" WITH LOGIN NOSUPERUSER/,
    );
    expect(appRoleStatements({ ...TARGET, roleExists: true })[0]).toMatch(
      /^ALTER ROLE "zappyo_app" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS/,
    );
  });

  it('sends the password only as its verifier', () => {
    expect(appRoleStatements(TARGET)[0]).toContain(
      "PASSWORD 'SCRAM-SHA-256$4096:c2FsdA==$c3RvcmVk:c2VydmVy'",
    );
  });

  it('never grants a right that changes the schema', () => {
    const grants = appRoleStatements(TARGET).filter((statement) => statement.includes('GRANT '));

    const rights = grants.map((grant) => /GRANT (.+?) ON /.exec(grant)?.[1] ?? grant);

    expect(rights.length).toBeGreaterThan(10);
    for (const granted of rights) {
      expect(granted).not.toMatch(/\b(CREATE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN|ALL)\b/);
    }
    expect(grants.some((grant) => /GRANT USAGE ON SCHEMA "public"/.test(grant))).toBe(true);
    expect(grants.some((grant) => /GRANT USAGE ON SCHEMA "analytics"/.test(grant))).toBe(true);
  });

  it('runs the partition functions with their owner rights and a fixed search path', () => {
    const statements = appRoleStatements(TARGET);

    for (const routine of OWNER_RIGHTS_FUNCTIONS) {
      expect(statements).toContain(
        `ALTER FUNCTION ${routine} SECURITY DEFINER SET search_path = pg_catalog, pg_temp`,
      );
      expect(statements).toContain(`REVOKE EXECUTE ON FUNCTION ${routine} FROM PUBLIC`);
    }
  });
});
