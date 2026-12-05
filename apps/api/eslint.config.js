import { zappyoEslintConfig } from '@zappyo/config/eslint';

export default [
  ...zappyoEslintConfig({ kind: 'node-app', tsconfigRootDir: import.meta.dirname }),
  {
    // Cryptography lives only in src/common/crypto (kyp/backend/security.md section 5).
    files: ['src/**/*.ts'],
    ignores: ['src/common/crypto/**', '**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: ['node:crypto', 'crypto', 'argon2', 'otpauth'].map((name) => ({
            name,
            message: 'Use the helpers in src/common/crypto instead.',
          })),
        },
      ],
    },
  },
];
