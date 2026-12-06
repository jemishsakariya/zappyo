/**
 * Public URLs, built at read time from a key and the configuration (kyp/backend/storage.md rule 3). These
 * are the only functions that make a public file URL: the database never holds one, so changing the
 * storage provider or the public domain changes only the environment.
 */
import type { StorageConfig } from './config.js';
import { StorageError } from './errors.js';
import { checkRelativePath, isMediaKey, storageKeys } from './keys.js';

export interface PublicUrls {
  /** `{protocol}://{gameKey}.{gameDomain}/{buildId}/{entryPoint}`. */
  gameEntry(gameKey: string, buildId: string, entryPoint: string): string;
  /**
   * The same file on the preview host, behind a preview token:
   * `{protocol}://preview-{gameKey}.{gameDomain}/{token}/{buildId}/{entryPoint}`.
   */
  gamePreview(gameKey: string, buildId: string, entryPoint: string, token: string): string;
  /** The assets-host URL of a media key (`media/…`). */
  media(key: string): string;
}

/** The characters the proxy accepts in a preview token, the first segment of a preview path. */
const PREVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_~.-]{16,1024}$/;

/** Each part of a path is percent-encoded; the `/` between parts stays. */
function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function createPublicUrls(
  config: Pick<StorageConfig, 'mediaPublicBaseUrl' | 'gameDomain' | 'gameDomainProtocol'>,
): PublicUrls {
  function gameUrl(
    hostLabel: string,
    pathPrefix: string,
    gameKey: string,
    buildId: string,
    entryPoint: string,
  ): string {
    // The key builder checks the game key, build id and path; its result is not used otherwise.
    storageKeys.buildFile(gameKey, buildId, entryPoint);
    return `${config.gameDomainProtocol}://${hostLabel}.${config.gameDomain}/${pathPrefix}${buildId}/${encodePath(entryPoint)}`;
  }

  return {
    gameEntry: (gameKey, buildId, entryPoint) => gameUrl(gameKey, '', gameKey, buildId, entryPoint),
    gamePreview(gameKey, buildId, entryPoint, token) {
      if (!PREVIEW_TOKEN_PATTERN.test(token)) {
        throw new StorageError('INVALID_KEY', 'A preview token has only URL-safe characters.');
      }
      return gameUrl(`preview-${gameKey}`, `${token}/`, gameKey, buildId, entryPoint);
    },
    media(key) {
      if (!isMediaKey(key)) {
        throw new StorageError('INVALID_KEY', 'Only media keys have a public URL.');
      }
      checkRelativePath(key);
      return `${config.mediaPublicBaseUrl}/${encodePath(key)}`;
    },
  };
}
