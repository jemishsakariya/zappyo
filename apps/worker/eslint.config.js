import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default [...zappyoEslintConfig({ kind: 'node-app', tsconfigRootDir: import.meta.dirname })];
