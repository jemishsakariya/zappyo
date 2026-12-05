import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default zappyoEslintConfig({
  kind: 'storage-package',
  tsconfigRootDir: import.meta.dirname,
});
