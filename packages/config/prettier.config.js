/**
 * Prettier settings from kyp/conventions.md section 11:
 * 2 spaces, single quotes, semicolons, trailing commas, 100-character lines.
 * @type {import('prettier').Config}
 */
export const prettierConfig = {
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: true,
  trailingComma: 'all',
  endOfLine: 'lf',
};

export default prettierConfig;
