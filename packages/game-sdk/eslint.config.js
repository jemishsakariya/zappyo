import { zappyoEslintConfig } from '@zappyo/config/eslint';

/** The example games are plain browser scripts, loaded with `<script>` tags; Phaser is a global there. */
const EXAMPLE_GLOBALS = {
  window: 'readonly',
  document: 'readonly',
  Image: 'readonly',
  performance: 'readonly',
  requestAnimationFrame: 'readonly',
  Phaser: 'readonly',
};

export default [
  ...zappyoEslintConfig({ kind: 'bottom-package', tsconfigRootDir: import.meta.dirname }),
  {
    files: ['examples/**/*.js'],
    languageOptions: { sourceType: 'script', globals: EXAMPLE_GLOBALS },
  },
];
