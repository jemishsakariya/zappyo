import { zappyoEslintConfig } from './eslint/index.js';

export default zappyoEslintConfig({
  kind: 'tooling',
  tsconfigRootDir: import.meta.dirname,
  ignores: ['eslint/fixtures/**'],
});
