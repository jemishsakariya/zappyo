import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default zappyoEslintConfig({
  kind: 'package',
  react: 'react',
  tsconfigRootDir: import.meta.dirname,
});
