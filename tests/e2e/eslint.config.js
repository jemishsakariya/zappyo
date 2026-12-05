import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default zappyoEslintConfig({
  kind: 'tooling',
  tsconfigRootDir: import.meta.dirname,
  ignores: ['playwright-report/**', 'test-results/**'],
});
