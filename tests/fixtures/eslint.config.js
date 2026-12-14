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
    files: ['samples/playcanvas-*/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...BROWSER_GLOBALS, pc: 'readonly' } },
  },
];
