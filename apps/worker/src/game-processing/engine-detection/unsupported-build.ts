/**
 * Uploads that are not a web build at all (kyp/backend/game-pipeline.md section 8). Today: a Unity project
 * folder, which people upload when they mean the WebGL build Unity makes from it. The build fails with
 * `UNSUPPORTED_BUILD` and a message that says what to upload instead.
 */
import type { BuildErrorCode } from '@zappyo/validation';

export interface UnsupportedBuild {
  code: Extract<BuildErrorCode, 'UNSUPPORTED_BUILD'>;
  message: string;
}

/**
 * A Unity project has `Assets/` and `ProjectSettings/ProjectVersion.txt` in its main folder. It is only
 * refused when the main folder has no HTML page, so a WebGL build that ships next to its project still
 * passes.
 */
export function findUnsupportedBuild(paths: readonly string[]): UnsupportedBuild | null {
  const hasAssets = paths.some((path) => path.startsWith('Assets/'));
  const hasProjectVersion = paths.includes('ProjectSettings/ProjectVersion.txt');
  const hasRootPage = paths.some((path) => !path.includes('/') && /\.html?$/iu.test(path));
  if (hasAssets && hasProjectVersion && !hasRootPage) {
    return {
      code: 'UNSUPPORTED_BUILD',
      message:
        'This is a Unity project, not a game build. In Unity, build the project for the Web (WebGL) platform and upload the folder that build makes: it holds index.html and a Build folder.',
    };
  }
  return null;
}
