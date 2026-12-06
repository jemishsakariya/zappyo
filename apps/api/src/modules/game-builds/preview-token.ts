/**
 * Build preview tokens (kyp/backend/game-pipeline.md section 11, BE-0007). A token names one game key, one
 * build and the admin who asked for it, and expires after 15 minutes. It travels as the first segment of
 * the preview URL's path, so it uses only characters the proxy accepts there (`base64url` and `.`).
 *
 * The signing secret is derived from `ENCRYPTION_KEY` for this one use, as the IP hash key is: no new
 * secret to manage, and a preview token can never be mistaken for any other signed token.
 */
import { createTokenSigner, deriveSecret } from '../../common/crypto/index.js';

export const PREVIEW_TOKEN_LIFETIME_SECONDS = 15 * 60;
const PURPOSE = 'build-preview';

export interface PreviewGrant {
  gameKey: string;
  buildId: string;
  adminUserId: string;
}

export interface IssuedPreviewToken {
  token: string;
  /** Unix time in seconds. */
  expiresAt: number;
}

export interface PreviewTokens {
  issue(grant: PreviewGrant): IssuedPreviewToken;
  /** What a valid, unexpired token grants; `null` for anything else. */
  read(token: string): PreviewGrant | null;
}

export interface PreviewTokenOptions {
  /** The current `ENCRYPTION_KEY` (hex). */
  encryptionKeyHex: string;
  /** Current time in milliseconds. */
  now?: () => number;
}

export function createPreviewTokens({
  encryptionKeyHex,
  now = Date.now,
}: PreviewTokenOptions): PreviewTokens {
  const signer = createTokenSigner({
    purpose: PURPOSE,
    secret: deriveSecret(encryptionKeyHex, 'zappyo-build-preview-token'),
    now,
  });

  return {
    issue({ gameKey, buildId, adminUserId }) {
      const token = signer.sign(
        [gameKey, buildId, adminUserId].join(':'),
        PREVIEW_TOKEN_LIFETIME_SECONDS,
      );
      return { token, expiresAt: Math.floor(now() / 1000) + PREVIEW_TOKEN_LIFETIME_SECONDS };
    },

    read(token) {
      const payload = signer.verify(token);
      if (payload === null) {
        return null;
      }
      const [gameKey, buildId, adminUserId, extra] = payload.subject.split(':');
      if (
        gameKey === undefined ||
        buildId === undefined ||
        adminUserId === undefined ||
        extra !== undefined
      ) {
        return null;
      }
      return { gameKey, buildId, adminUserId };
    },
  };
}
