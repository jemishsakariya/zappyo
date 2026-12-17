import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { zappyoEslintConfig } from './index.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/**
 * Lint one line of code as if it were a file of the given workspace kind,
 * and return the messages of the import-boundary rule only.
 * @param {import('./index.js').WorkspaceKind} kind
 * @param {string} code
 */
async function boundaryErrors(kind, code) {
  const eslint = new ESLint({
    cwd: fixturesDir,
    overrideConfigFile: true,
    overrideConfig: zappyoEslintConfig({ kind, tsconfigRootDir: fixturesDir }),
  });
  const [result] = await eslint.lintText(code, { filePath: path.join(fixturesDir, 'sample.ts') });
  return (result?.messages ?? []).filter((message) => message.ruleId === 'no-restricted-imports');
}

describe('import-boundary rules', () => {
  it('refuses an app importing another app', async () => {
    const errors = await boundaryErrors('browser-app', "export { x } from '@zappyo/admin';\n");
    expect(errors).toHaveLength(1);
  });

  it('refuses a browser app importing the database package', async () => {
    const errors = await boundaryErrors('browser-app', "export { db } from '@zappyo/database';\n");
    expect(errors).toHaveLength(1);
  });

  it('refuses a browser app importing the storage package', async () => {
    const errors = await boundaryErrors('browser-app', "export { s } from '@zappyo/storage';\n");
    expect(errors).toHaveLength(1);
  });

  it('allows a node app to import the database package', async () => {
    const errors = await boundaryErrors('node-app', "export { db } from '@zappyo/database';\n");
    expect(errors).toHaveLength(0);
  });

  it('refuses a deep import into another package', async () => {
    const errors = await boundaryErrors(
      'node-app',
      "export { x } from '@zappyo/utilities/src/slug';\n",
    );
    expect(errors).toHaveLength(1);
  });

  it('refuses the S3 client outside the storage package', async () => {
    const errors = await boundaryErrors(
      'node-app',
      "export { S3Client } from '@aws-sdk/client-s3';\n",
    );
    expect(errors).toHaveLength(1);
  });

  it('allows the S3 client inside the storage package', async () => {
    const errors = await boundaryErrors(
      'storage-package',
      "export { S3Client } from '@aws-sdk/client-s3';\n",
    );
    expect(errors).toHaveLength(0);
  });

  it('refuses Prisma outside the database package', async () => {
    const errors = await boundaryErrors(
      'node-app',
      "export { PrismaPg } from '@prisma/adapter-pg';\n",
    );
    expect(errors).toHaveLength(1);
  });

  it('refuses Sentry outside the monitoring package, and allows it inside', async () => {
    const outside = await boundaryErrors('node-app', "export { init } from '@sentry/node';\n");
    const inside = await boundaryErrors(
      'monitoring-package',
      "export { init } from '@sentry/node';\n",
    );
    expect(outside).toHaveLength(1);
    expect(inside).toHaveLength(0);
  });

  it('refuses the monitoring package importing another Zappyo package', async () => {
    const errors = await boundaryErrors('monitoring-package', "export { x } from '@zappyo/ui';\n");
    expect(errors).toHaveLength(1);
  });

  it('allows a bottom package (validation, utilities, game-sdk) to use the shared tooling config', async () => {
    const errors = await boundaryErrors(
      'bottom-package',
      "export { x } from '@zappyo/config/vitest';\n",
    );
    expect(errors).toHaveLength(0);
  });

  it('refuses a bottom package (validation, utilities, game-sdk) importing another Zappyo package', async () => {
    const errors = await boundaryErrors('bottom-package', "export { x } from '@zappyo/ui';\n");
    expect(errors).toHaveLength(1);
  });
});
