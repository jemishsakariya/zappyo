/**
 * The building-blocks gallery (`/internal/gallery`, P1-AD-13) answers only while `ADMIN_ENABLE_GALLERY` is on,
 * which the servers the tests start set. On the release stack (`E2E_EXTERNAL_SERVERS`, decision 0036) the
 * production proxy refuses every `/internal/*` path on every host, so the gallery cannot be reached there,
 * and the tests that open it are skipped: they try shared components, which are the same code on every
 * pull request. `security-headers.spec.ts` checks the refusal instead.
 */
import { optionalEnv } from './test-env';

export const GALLERY_IS_REACHABLE = optionalEnv('E2E_EXTERNAL_SERVERS') !== 'true';

export const GALLERY_SKIP_REASON =
  'The production proxy refuses /internal/* on the release stack, so the gallery is not reachable there (decision 0036).';
