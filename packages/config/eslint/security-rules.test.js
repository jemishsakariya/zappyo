import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { zappyoEslintConfig } from './index.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/**
 * Lint some code as if it were the given file of a workspace and return the messages of the
 * `no-restricted-properties` rule only.
 * @param {import('./index.js').WorkspaceKind} kind
 * @param {string} code
 * @param {string} fileName
 */
async function restrictedProperties(kind, code, fileName = 'sample.ts') {
  const eslint = new ESLint({
    cwd: fixturesDir,
    overrideConfigFile: true,
    overrideConfig: zappyoEslintConfig({ kind, tsconfigRootDir: fixturesDir }),
  });
  const [result] = await eslint.lintText(code, { filePath: path.join(fixturesDir, fileName) });
  return (result?.messages ?? []).filter(
    (message) => message.ruleId === 'no-restricted-properties',
  );
}

describe('security rules (P8-PL-09)', () => {
  it('refuses document.domain in a browser app, read or written (decision 0016)', async () => {
    const written = await restrictedProperties(
      'browser-app',
      "document.domain = 'zappyo.games';\nexport {};\n",
    );
    const read = await restrictedProperties(
      'browser-app',
      'export const domain = document.domain;\n',
    );

    expect(written).toHaveLength(1);
    expect(written[0]?.message).toContain('decision 0016');
    expect(read).toHaveLength(1);
  });

  it('refuses document.domain in a test file too', async () => {
    const errors = await restrictedProperties(
      'browser-app',
      'export const domain = document.domain;\n',
      'sample.test.ts',
    );

    expect(errors).toHaveLength(1);
  });

  it('refuses the string-built SQL forms of Prisma', async () => {
    const code = [
      'declare const database: { $queryRawUnsafe(q: string): unknown; $executeRawUnsafe(q: string): unknown };',
      "export const rows = database.$queryRawUnsafe('SELECT 1');",
      "export const count = database.$executeRawUnsafe('DELETE FROM games');",
      '',
    ].join('\n');

    const errors = await restrictedProperties('node-app', code);

    expect(errors).toHaveLength(2);
    expect(errors[0]?.message).toContain('tagged template');
  });

  it('allows the tagged-template forms', async () => {
    const code = [
      'declare const database: { $queryRaw(q: TemplateStringsArray, ...values: unknown[]): unknown };',
      "const id = 'x';",
      'export const rows = database.$queryRaw`SELECT 1 WHERE id = ${id}`;',
      '',
    ].join('\n');

    expect(await restrictedProperties('node-app', code)).toHaveLength(0);
  });

  it('lets a test set up fixed statements with the string forms, but still not read the environment', async () => {
    const code = [
      'declare const database: { $executeRawUnsafe(q: string): unknown };',
      "export const done = database.$executeRawUnsafe('DROP TRIGGER t ON audit_logs');",
      'export const secret = process.env.SECRET;',
      '',
    ].join('\n');

    const errors = await restrictedProperties('node-app', code, 'sample.test.ts');

    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('config module');
  });
});
