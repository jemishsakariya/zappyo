/**
 * Finding the page a game starts from (kyp/backend/game-pipeline.md section 7), part of the `DETECT` stage.
 *
 * 1. The admin's choice (override), if that file is in the build.
 * 2. Else `index.html` in the build's main folder (any letter case; a nested root folder is already gone).
 * 3. Else the only HTML file in the main folder.
 * 4. Else the build fails with `ENTRY_POINT_NOT_FOUND`, listing the HTML files, so the admin can choose one
 *    and retry from `DETECT`.
 */
import type { BuildErrorCode } from '@zappyo/validation';

/** The most candidates listed; `detection_details.entryPointCandidates` holds at most 50. */
const MAX_CANDIDATES = 50;

export type EntryPointResult =
  | { ok: true; entryPoint: string }
  | {
      ok: false;
      code: Extract<BuildErrorCode, 'ENTRY_POINT_NOT_FOUND'>;
      message: string;
      /** HTML files the admin can choose from, main folder first. */
      candidates: string[];
    };

/** Picks the entry point among the build's file paths (after extraction). */
export function findEntryPoint(
  paths: readonly string[],
  override: string | null,
): EntryPointResult {
  const candidates = htmlFilesOf(paths);
  if (override !== null) {
    return paths.includes(override)
      ? { ok: true, entryPoint: override }
      : notFound(
          `The chosen entry point ${JSON.stringify(override)} is not in this build. Choose one of its HTML files.`,
          candidates,
        );
  }
  const rootPages = candidates.filter((path) => !path.includes('/'));
  const index = rootPages.find((path) => path.toLowerCase() === 'index.html');
  if (index !== undefined) {
    return { ok: true, entryPoint: index };
  }
  const [onlyPage, ...otherPages] = rootPages;
  if (onlyPage !== undefined && otherPages.length === 0) {
    return { ok: true, entryPoint: onlyPage };
  }
  if (candidates.length === 0) {
    return notFound(
      'The build has no HTML file, so there is no page to start the game from.',
      candidates,
    );
  }
  return notFound(
    `The build has no index.html in its main folder and ${String(candidates.length)} HTML files to choose from. Choose the entry point, then retry.`,
    candidates,
  );
}

/** `.html` and `.htm` files, those in the main folder first, then by path. */
function htmlFilesOf(paths: readonly string[]): string[] {
  return paths
    .filter((path) => /\.html?$/iu.test(path))
    .sort((a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b));
}

function depthOf(path: string): number {
  return path.split('/').length;
}

function notFound(message: string, candidates: readonly string[]): EntryPointResult {
  return {
    ok: false,
    code: 'ENTRY_POINT_NOT_FOUND',
    message,
    candidates: candidates.slice(0, MAX_CANDIDATES),
  };
}
