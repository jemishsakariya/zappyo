/**
 * Lint for the k6 scripts (plain JavaScript run by k6, not a workspace). k6 needs each script's
 * `export default function` and gives the `__ENV` global; the rest is the shared tooling config.
 */
import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default [
  ...zappyoEslintConfig({ kind: 'tooling', tsconfigRootDir: import.meta.dirname }),
  { languageOptions: { globals: { __ENV: 'readonly' } } },
  { files: ['*.js'], ignores: ['eslint.config.js'], rules: { 'no-restricted-exports': 'off' } },
];
