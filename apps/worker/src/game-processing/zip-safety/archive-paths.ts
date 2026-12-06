/**
 * The ZIP- and disk-specific path helpers. The path rules themselves are shared with the API and live in
 * `@zappyo/validation` (`normaliseBuildPath`, kyp/backend/game-pipeline.md section 6).
 */
import { isAbsolute, relative, resolve, sep } from 'node:path';

const strictUtf8 = new TextDecoder('utf-8', { fatal: true });

/**
 * An entry name as UTF-8 text, or `undefined` when the bytes are not valid UTF-8. Older tools write names
 * in a DOS code page instead; those archives are refused rather than guessed at.
 */
export function decodeEntryName(raw: Uint8Array): string | undefined {
  try {
    return strictUtf8.decode(raw);
  } catch {
    return undefined;
  }
}

/**
 * The absolute target of a normalised path inside `folder`. Throws when the result is not strictly inside
 * the folder: a second guard, because `normaliseBuildPath` should already make that impossible.
 */
export function resolveInside(folder: string, path: string): string {
  const root = resolve(folder);
  const target = resolve(root, path);
  const fromRoot = relative(root, target);
  if (
    fromRoot === '' ||
    fromRoot === '..' ||
    fromRoot.startsWith(`..${sep}`) ||
    isAbsolute(fromRoot)
  ) {
    throw new Error(`The path ${JSON.stringify(path)} does not stay inside the build folder.`);
  }
  return target;
}
