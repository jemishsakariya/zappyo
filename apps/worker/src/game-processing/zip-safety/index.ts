/**
 * ZIP safety (kyp/backend/game-pipeline.md section 6): the checks that run before a build is extracted, and
 * the helpers extraction reuses. The path rules are shared with the API in `@zappyo/validation`.
 */
export {
  checkArchive,
  RATIO_CHECK_MIN_BYTES,
  type ArchiveCheckCode,
  type ArchiveCheckResult,
  type ArchiveLimits,
} from './archive-check.js';
export { decodeEntryName, resolveInside } from './archive-paths.js';
export { openZip } from './open-zip.js';
