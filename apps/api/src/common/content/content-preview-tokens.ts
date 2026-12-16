/**
 * Content preview tokens (P4-BE-07; kyp/backend/auth-and-permissions.md section 12). A token names one draft
 * page or post and the admin who asked for it, and expires after 15 minutes. The website sends it back as the
 * `token` query parameter of `/v1/preview/…` to render that one item as it is now.
 *
 * The signing secret is derived from `ENCRYPTION_KEY` for this one use, as the build preview token's is, so
 * a content preview token can never be mistaken for any other signed token.
 */
import { createTokenSigner, deriveSecret } from '../crypto/index.js';

export const CONTENT_PREVIEW_TOKEN_LIFETIME_SECONDS = 15 * 60;
const PURPOSE = 'content-preview';

/** What a token can be for. Blog posts come with P4-BE-08. */
export type ContentPreviewKind = 'page' | 'blog-post';

export interface ContentPreviewGrant {
  kind: ContentPreviewKind;
  itemId: string;
  adminUserId: string;
}

export interface IssuedContentPreviewToken {
  token: string;
  expiresAt: Date;
}

export interface ContentPreviewTokens {
  issue(grant: ContentPreviewGrant): IssuedContentPreviewToken;
  /** What a valid, unexpired token grants; `null` for anything else. */
  read(token: string): ContentPreviewGrant | null;
}

export interface ContentPreviewTokenOptions {
  /** The current `ENCRYPTION_KEY` (hex). */
  encryptionKeyHex: string;
  /** Current time in milliseconds. */
  now?: () => number;
}

function kindOf(value: string | undefined): ContentPreviewKind | null {
  return value === 'page' || value === 'blog-post' ? value : null;
}

export function createContentPreviewTokens({
  encryptionKeyHex,
  now = Date.now,
}: ContentPreviewTokenOptions): ContentPreviewTokens {
  const signer = createTokenSigner({
    purpose: PURPOSE,
    secret: deriveSecret(encryptionKeyHex, 'zappyo-content-preview-token'),
    now,
  });

  return {
    issue({ kind, itemId, adminUserId }) {
      const token = signer.sign(
        [kind, itemId, adminUserId].join(':'),
        CONTENT_PREVIEW_TOKEN_LIFETIME_SECONDS,
      );
      return { token, expiresAt: new Date(now() + CONTENT_PREVIEW_TOKEN_LIFETIME_SECONDS * 1000) };
    },

    read(token) {
      const payload = signer.verify(token);
      if (payload === null) {
        return null;
      }
      const [kindText, itemId, adminUserId, extra] = payload.subject.split(':');
      const kind = kindOf(kindText);
      if (
        kind === null ||
        itemId === undefined ||
        adminUserId === undefined ||
        extra !== undefined
      ) {
        return null;
      }
      return { kind, itemId, adminUserId };
    },
  };
}
