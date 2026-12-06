import { z } from 'zod';

/** Formats several Phase 2 contracts share (kyp/backend/game-pipeline.md, kyp/security.md). */

/** A SHA-256 digest as 64 lowercase hex characters. */
export const Sha256HexSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, 'Must be a SHA-256 digest: 64 lowercase hex characters.');

/**
 * A host name such as `api.example.com`: lowercase labels of letters, digits and hyphens, at least one dot,
 * no scheme, port, path or wildcard. Used for allowlists that become Content-Security-Policy sources.
 */
export const HostNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253, 'Use at most 253 characters.')
  .regex(
    /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'Use a host name such as api.example.com, without https:// or a path.',
  );

/** An `https://` address, at most 2,000 characters. Plain `http://` is refused. */
export const HttpsUrlSchema = z
  .url({ protocol: /^https$/, message: 'Use an https:// address.' })
  .max(2_000, 'Use at most 2,000 characters.');

/** True when the text holds a control character (U+0000 to U+001F, or U+007F). */
function hasControlCharacter(text: string): boolean {
  return [...text].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/** A calendar date, `YYYY-MM-DD`. */
export const CalendarDateSchema = z.iso.date();

/**
 * A file's path inside a build, as the admin or the browser gives it: `/`-separated, relative, without
 * `.` or `..` segments, backslashes, control characters or empty segments. The full safety rules (length per
 * segment, depth, case-insensitive duplicates) are `normaliseBuildPath` in `game-builds/build-paths.ts`.
 */
export const RelativeFilePathSchema = z
  .string()
  .min(1, 'Must not be empty.')
  .max(1_024, 'Use at most 1,024 characters.')
  .refine(
    (path) => !hasControlCharacter(path) && !path.includes('\\'),
    'Use / between folders, no control characters.',
  )
  .refine(
    (path) =>
      path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..'),
    'Use a relative path without empty, "." or ".." parts.',
  );

/** A file name as the browser reports it: no folders, no control characters, at most 255 characters. */
export const UploadFileNameSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(255, 'Use at most 255 characters.')
  .refine(
    (name) => !hasControlCharacter(name) && !/[/\\]/.test(name),
    'Use a file name without folders.',
  );
