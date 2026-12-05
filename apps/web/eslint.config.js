import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default zappyoEslintConfig({
  kind: 'browser-app',
  react: 'next',
  tsconfigRootDir: import.meta.dirname,
  ignores: ['next-env.d.ts', 'playwright-report/**', 'test-results/**'],
});
