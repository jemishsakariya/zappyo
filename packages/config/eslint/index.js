/**
 * The shared ESLint flat config for every Zappyo app and package.
 *
 * Each workspace calls `zappyoEslintConfig({ kind, tsconfigRootDir })` in its own eslint.config.js.
 * The `kind` decides which import-boundary rules apply (kyp/folder-structure.md, "Who may import what").
 */
import js from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import { reactLayer, REACT_RESTRICTED_SYNTAX } from './react.js';
import { buildRestrictedImports } from './restricted-imports.js';

/**
 * @typedef {'node-app' | 'browser-app' | 'package' | 'bottom-package' | 'monitoring-package' | 'storage-package' | 'database-package' | 'tooling'} WorkspaceKind
 */

/** Files allowed to read `process.env`: only the config module of each app (kyp/conventions.md section 7). */
const CONFIG_FILES = [
  '**/config/**/*.ts',
  '**/lib/config.ts',
  '**/lib/env.ts',
  '**/*.config.{js,ts,mjs}',
  // Vitest global setup reads the test services' addresses and hands them to tests with `provide`.
  '**/test/global-setup.ts',
];

/** Files where a default export is required by a framework or tool. */
const DEFAULT_EXPORT_FILES = [
  '**/*.config.{js,ts,mjs}',
  '**/app/**/{page,layout,not-found,error,global-error,loading,template,default,robots,sitemap,icon,manifest}.{ts,tsx}',
  '**/{proxy,middleware}.ts',
];

/** `no-restricted-syntax` entries for every workspace. */
const BASE_RESTRICTED_SYNTAX = [
  {
    selector: 'TSEnumDeclaration',
    message:
      'Use a string-literal union or an `as const` object instead of an enum (kyp/conventions.md section 2).',
  },
];

/** Configuration is read once, in the config module (kyp/conventions.md section 7). */
const PROCESS_ENV_RESTRICTION = {
  object: 'process',
  property: 'env',
  message: 'Read configuration through the config module only.',
};

/**
 * Never touch `document.domain`: game hosts are the same site as our pages, and relaxing the origin would
 * let a game script reach them (decision 0016, rule 5.4).
 */
const DOCUMENT_DOMAIN_RESTRICTION = {
  object: 'document',
  property: 'domain',
  message: 'Never use document.domain: game hosts are the same site (decision 0016).',
};

/**
 * String-built SQL (kyp/backend/security.md section 1, "SQL"). `$queryRaw` and `$executeRaw` with a tagged
 * template or `sql` keep every value a parameter; the `…Unsafe` forms take a plain string. Tests may use
 * them for fixed set-up statements.
 */
const UNSAFE_SQL_RESTRICTIONS = ['$queryRawUnsafe', '$executeRawUnsafe'].map((property) => ({
  property,
  message: `Never build SQL from strings: use $queryRaw or $executeRaw with a tagged template or sql (kyp/backend/security.md section 1).`,
}));

/** Test files: everything above but the unsafe SQL forms, which set up fixed statements there. */
const TEST_FILES = ['**/*.{test,spec}.{ts,tsx,js}', '**/test/**/*.ts'];

/**
 * Build the ESLint config for one workspace.
 * @param {{ kind: WorkspaceKind, tsconfigRootDir: string, ignores?: string[], react?: 'react' | 'next' }} options
 *   `react` adds the React layer (`'next'` also adds the Next.js rules): hooks, accessibility, design tokens.
 * @returns {import('typescript-eslint').ConfigArray}
 */
export function zappyoEslintConfig({ kind, tsconfigRootDir, ignores = [], react }) {
  const restrictedSyntax =
    react === undefined
      ? BASE_RESTRICTED_SYNTAX
      : [...BASE_RESTRICTED_SYNTAX, ...REACT_RESTRICTED_SYNTAX];
  return tseslint.config(
    { ignores: ['**/dist/**', '**/.next/**', '**/coverage/**', '**/generated/**', ...ignores] },
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
        globals: kind === 'browser-app' ? { ...globals.browser, ...globals.node } : globals.node,
      },
      rules: {
        // Readability (kyp/conventions.md section 1–2).
        'no-console': 'error',
        'no-nested-ternary': 'error',
        eqeqeq: ['error', 'always'],
        'prefer-const': 'error',
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-non-null-assertion': 'error',
        '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/explicit-module-boundary-types': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        'no-restricted-syntax': ['error', ...restrictedSyntax],
        // Named exports only (kyp/conventions.md section 4).
        'no-restricted-exports': [
          'error',
          {
            restrictDefaultExports: {
              direct: true,
              named: true,
              defaultFrom: true,
              namedFrom: true,
              namespaceFrom: true,
            },
          },
        ],
        // Import boundaries (kyp/folder-structure.md).
        'no-restricted-imports': ['error', buildRestrictedImports(kind)],
        // Configuration only in the config module; two security rules (kyp/security.md section 9).
        'no-restricted-properties': [
          'error',
          PROCESS_ENV_RESTRICTION,
          DOCUMENT_DOMAIN_RESTRICTION,
          ...UNSAFE_SQL_RESTRICTIONS,
        ],
      },
    },
    ...(react === undefined
      ? []
      : reactLayer({ next: react === 'next', restrictedSyntax: BASE_RESTRICTED_SYNTAX })),
    {
      files: TEST_FILES,
      rules: {
        'no-restricted-properties': ['error', PROCESS_ENV_RESTRICTION, DOCUMENT_DOMAIN_RESTRICTION],
      },
    },
    { files: CONFIG_FILES, rules: { 'no-restricted-properties': 'off' } },
    { files: DEFAULT_EXPORT_FILES, rules: { 'no-restricted-exports': 'off' } },
    {
      files: ['**/*.js', '**/*.mjs'],
      ...tseslint.configs.disableTypeChecked,
      rules: {
        ...tseslint.configs.disableTypeChecked.rules,
        '@typescript-eslint/explicit-module-boundary-types': 'off',
      },
    },
    prettierConfig,
  );
}
