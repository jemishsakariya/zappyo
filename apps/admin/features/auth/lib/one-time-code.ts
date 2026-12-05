/** The authenticator app's codes have six digits. */
export const ONE_TIME_CODE_LENGTH = 6;

/** The look of a six-digit code field: large, centred, spaced digits. */
export const ONE_TIME_CODE_INPUT_CLASS =
  'h-12 text-center font-mono text-title-small tracking-[0.4em]';

/** Keeps the first six digits only, so a pasted `123 456` or `123-456` still works. */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, ONE_TIME_CODE_LENGTH);
}

/** `JBSWY3DPEHPK3PXP` → `JBSW Y3DP EHPK 3PXP`, easier to read and type by hand. */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, '$1 ');
}

/** The text file the Download button saves: one code per line, with a title. */
export function recoveryCodesFile(codes: readonly string[]): string {
  return [
    'Zappyo Admin recovery codes',
    'Each code works once. Keep this file somewhere safe.',
    '',
    ...codes,
    '',
  ].join('\n');
}
