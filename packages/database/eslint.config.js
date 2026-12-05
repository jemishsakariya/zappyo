import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default zappyoEslintConfig({
  kind: 'database-package',
  tsconfigRootDir: import.meta.dirname,
});
