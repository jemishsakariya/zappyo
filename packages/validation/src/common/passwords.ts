/**
 * Password rules (kyp/backend/auth-and-permissions.md section 2): 12 to 128 characters for admins, 8 to 128
 * for players, no forced character classes, and not one of the very common passwords. The same schema checks
 * the form in the admin panel or on the website and the request in the API.
 *
 * The built-in list is short: common passwords that are 8 characters or longer, plus patterns (one repeated
 * character, a run of digits or keyboard letters). A longer list can replace it later without changing the
 * callers.
 */
import { z } from 'zod';

export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const PLAYER_PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH_LIMIT = 128;

const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  // 8 to 11 characters (player passwords may be this short).
  'password',
  'password1',
  'password12',
  'password123',
  'passw0rd',
  'p@ssw0rd',
  'iloveyou',
  'iloveyou1',
  'sunshine',
  'sunshine1',
  'princess',
  'princess1',
  'football',
  'football1',
  'baseball',
  'baseball1',
  'welcome1',
  'welcome123',
  'letmein1',
  'letmein123',
  'trustno1',
  'superman',
  'starwars',
  'whatever',
  'computer',
  'internet',
  'abc12345',
  'abcd1234',
  'monkey123',
  'dragon123',
  'master123',
  'qwerty12',
  'qwerty123',
  'qwerty1234',
  '1q2w3e4r',
  '1qaz2wsx',
  'zaq12wsx',
  'zappyo123',
  'zappyo1234',
  // 12 characters or longer.
  'password1234',
  'password12345',
  'password123456',
  'passwordpassword',
  'password1234567890',
  '123456789012',
  '1234567890123',
  '12345678901234',
  '123456123456',
  '123123123123',
  '111111111111',
  '000000000000',
  'qwertyuiopas',
  'qwertyuiop123',
  'qwerty123456',
  'qwertyqwerty',
  '1q2w3e4r5t6y',
  '1qaz2wsx3edc',
  'zaq12wsxcde3',
  'asdfghjkl123',
  'iloveyou1234',
  'iloveyouiloveyou',
  'letmein12345',
  'welcome12345',
  'welcome123456',
  'administrator',
  'administrator1',
  'admin1234567',
  'adminadmin123',
  'changeme1234',
  'trustno1trustno1',
  'football1234',
  'baseball1234',
  'princess1234',
  'sunshine1234',
  'superman1234',
  'starwars1234',
  'monkey123456',
  'dragon123456',
  'master123456',
  'computer1234',
  'internet1234',
  'abcdefghijkl',
  'abcdefgh1234',
  'abc123abc123',
  'zappyo123456',
  'zappyozappyo',
  'correcthorsebatterystaple',
]);

const KEYBOARD_ROWS = [
  '1234567890',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  'abcdefghijklmnopqrstuvwxyz',
];

/** True for passwords that are on the list or follow an obvious pattern. Case and spaces do not matter. */
export function isCommonPassword(password: string): boolean {
  const simple = password.toLowerCase().replaceAll(/\s+/g, '');
  if (COMMON_PASSWORDS.has(simple)) {
    return true;
  }
  if (/^(.)\1*$/.test(simple)) {
    return true;
  }
  return KEYBOARD_ROWS.some((row) => {
    const doubled = row + row;
    return doubled.includes(simple) || doubled.split('').reverse().join('').includes(simple);
  });
}

export const AdminNewPasswordSchema = z
  .string()
  .min(ADMIN_PASSWORD_MIN_LENGTH, `Use at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH_LIMIT, `Use at most ${PASSWORD_MAX_LENGTH_LIMIT} characters.`)
  .refine((password) => !isCommonPassword(password), {
    message: 'This password is too common. Choose another one.',
  });

export const PlayerNewPasswordSchema = z
  .string()
  .min(PLAYER_PASSWORD_MIN_LENGTH, `Use at least ${PLAYER_PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH_LIMIT, `Use at most ${PASSWORD_MAX_LENGTH_LIMIT} characters.`)
  .refine((password) => !isCommonPassword(password), {
    message: 'This password is too common. Choose another one.',
  });
