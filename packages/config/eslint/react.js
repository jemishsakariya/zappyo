/**
 * The React and Next.js layer of the shared ESLint config, for the website, the admin panel and
 * packages/ui (kyp/frontend/conventions.md).
 */
import nextPlugin from '@next/eslint-plugin-next';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';

import { zappyoPlugin } from './design-tokens-rule.js';

/**
 * The only files that may render HTML from a string (kyp/frontend/security.md section 4,
 * kyp/adminpanel/security.md section 7): the website's and the admin panel's rich-text viewers, which clean
 * it first, JSON-LD, and the fixed scripts of `<head>` (before paint, and Consent Mode's defaults).
 */
export const INNER_HTML_FILES = [
  '**/rich-text.tsx',
  '**/rich-text-viewer.tsx',
  '**/json-ld.tsx',
  '**/theme-script.tsx',
  '**/sidebar-script.tsx',
  '**/consent-mode-script.tsx',
];

/** `no-restricted-syntax` entries for React code. */
export const REACT_RESTRICTED_SYNTAX = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message:
      'Only RichText, JSON-LD and the theme, sidebar and Consent Mode scripts may render HTML from a string (frontend/security.md section 4).',
  },
];

/**
 * @param {{ next: boolean, restrictedSyntax: unknown[] }} options `restrictedSyntax` is the base list;
 *   files that may use `dangerouslySetInnerHTML` get it without the React entries.
 */
export function reactLayer({ next, restrictedSyntax }) {
  return [
    {
      files: ['**/*.{ts,tsx}'],
      plugins: { 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y, zappyo: zappyoPlugin },
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      rules: {
        ...reactHooks.configs.flat['recommended-latest'].rules,
        ...jsxA11y.flatConfigs.recommended.rules,
        // The controls of @zappyo/ui count as controls inside a label.
        'jsx-a11y/label-has-associated-control': [
          'error',
          { controlComponents: ['Checkbox', 'Radio', 'Select'] },
        ],
        'zappyo/no-raw-colors': 'error',
      },
    },
    ...(next
      ? [
          {
            files: ['**/*.{ts,tsx}'],
            plugins: { '@next/next': nextPlugin },
            rules: {
              ...nextPlugin.configs.recommended.rules,
              ...nextPlugin.configs['core-web-vitals'].rules,
              // Our apps use the App Router only; this rule looks for a pages/ folder.
              '@next/next/no-html-link-for-pages': 'off',
            },
          },
        ]
      : []),
    {
      files: ['**/tokens/**', '**/*.test.{ts,tsx}', 'tests/**'],
      rules: { 'zappyo/no-raw-colors': 'off' },
    },
    {
      files: INNER_HTML_FILES,
      rules: { 'no-restricted-syntax': ['error', ...restrictedSyntax] },
    },
  ];
}
