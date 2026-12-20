import { zappyoEslintConfig } from '@zappyo/config/eslint';

/** The sample games are browser scripts: Three.js's is a module, PlayCanvas's a classic script with `pc`. */
const BROWSER_GLOBALS = { window: 'readonly', document: 'readonly' };

export default [
  ...zappyoEslintConfig({ kind: 'tooling', tsconfigRootDir: import.meta.dirname }),
  {
    files: ['samples/threejs-*/**/*.js'],
    languageOptions: { sourceType: 'module', globals: BROWSER_GLOBALS },
  },
  {
    // The threaded test game (P8-FE-12): a classic page script and its dedicated worker.
    files: ['samples/threaded-worker/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...BROWSER_GLOBALS,
        self: 'readonly',
        Worker: 'readonly',
        setTimeout: 'readonly',
        fetch: 'readonly',
        URLSearchParams: 'readonly',
      },
    },
  },
  {
    files: ['samples/playcanvas-*/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...BROWSER_GLOBALS, pc: 'readonly' } },
  },
];
