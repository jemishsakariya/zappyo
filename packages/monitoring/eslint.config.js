import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default zappyoEslintConfig({
  kind: 'monitoring-package',
  tsconfigRootDir: import.meta.dirname,
});
