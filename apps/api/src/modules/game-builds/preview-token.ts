/**
 * Build preview tokens (kyp/backend/game-pipeline.md section 11, BE-0007). A token names one game key (or a
 * submission's preview key), one build and the admin who asked for it, and expires after 15 minutes. It travels as the first segment of
 * the preview URL's path, so it uses only characters the proxy accepts there (`base64url` and `.`).
 *
 * The signing secret is derived from `ENCRYPTION_KEY` for this one use, as the IP hash key is: no new
 * secret to manage, and a preview token can never be mistaken for any other signed token.
 */
import { createTokenSigner, deriveSecret } from '../../common/crypto/index.js';

export const PREVIEW_TOKEN_LIFETIME_SECONDS = 15 * 60;
const PURPOSE = 'build-preview';

/**
 * What a token opens. A game build's token names its game key; a submission's names the submission's
 * preview key (decision 0028 section 5). The signed text of a game token is unchanged
 * (`{gameKey}:{buildId}:{adminUserId}`); a submission token starts with `submission:`.
 */
export type PreviewGrant =
  | { kind: 'game'; gameKey: string; buildId: string; adminUserId: string }
  | { kind: 'submission'; previewKey: string; buildId: string; adminUserId: string };

/** The game or preview key of the host a grant is for (`preview-{key}.<GAME_DOMAIN>`). */
export function previewHostKeyOf(grant: PreviewGrant): string {
  return grant.kind === 'game' ? grant.gameKey : grant.previewKey;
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

const SUBMISSION_KIND = 'submission';

function subjectOf(grant: PreviewGrant): string {
  return grant.kind === 'game'
    ? [grant.gameKey, grant.buildId, grant.adminUserId].join(':')
    : [SUBMISSION_KIND, grant.previewKey, grant.buildId, grant.adminUserId].join(':');
}

function grantOf(subject: string): PreviewGrant | null {
  const parts = subject.split(':');
  if (parts.some((part) => part === '')) {
    return null;
  }
  // Game keys are short random lowercase codes, so a game key is never the word `submission`.
  if (parts.length === 3 && parts[0] !== SUBMISSION_KIND) {
    const [gameKey = '', buildId = '', adminUserId = ''] = parts;
    return { kind: 'game', gameKey, buildId, adminUserId };
  }
  if (parts.length === 4 && parts[0] === SUBMISSION_KIND) {
    const [, previewKey = '', buildId = '', adminUserId = ''] = parts;
    return { kind: 'submission', previewKey, buildId, adminUserId };
  }
  return null;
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
    issue(grant) {
      const token = signer.sign(subjectOf(grant), PREVIEW_TOKEN_LIFETIME_SECONDS);
      return { token, expiresAt: Math.floor(now() / 1000) + PREVIEW_TOKEN_LIFETIME_SECONDS };
    },

    read(token) {
      const payload = signer.verify(token);
      return payload === null ? null : grantOf(payload.subject);
    },
  };
}
