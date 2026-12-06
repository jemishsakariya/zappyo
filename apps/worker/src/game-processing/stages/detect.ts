/**
 * The `DETECT` stage (kyp/backend/game-pipeline.md sections 7 and 8), in this order:
 *
 * 1. An upload that is not a web build at all (a Unity project) fails `UNSUPPORTED_BUILD`.
 * 2. The entry point: the admin's choice (`override`) or the rules of section 7.
 * 3. The engine, from the entry page found. Advisory: it never fails a build, and it is worked out even
 *    when there is no entry point, so the admin sees a guess while choosing one.
 *
 * The result is returned whole, even on failure, so the job can save the detection details (with the
 * entry-point candidates) before it stops the build.
 */
import type { DetectionDetails, GameType } from '@zappyo/validation';

import {
  detectEngine,
  detectionDetailsOf,
  findUnsupportedBuild,
  loadBuildView,
} from '../engine-detection/index.js';

import { failed, type BuildFailure } from './build-failure.js';
import { findEntryPoint } from './entry-point.js';

export interface DetectResult {
  entryPoint: string | null;
  detectedGameType: GameType | null;
  detectionDetails: DetectionDetails | null;
  /** Why the build stops here, or `null`. */
  failure: BuildFailure | null;
}

export async function detectBuild(
  folder: string,
  paths: readonly string[],
  override: string | null,
): Promise<DetectResult> {
  const unsupported = findUnsupportedBuild(paths);
  if (unsupported !== null) {
    return {
      entryPoint: null,
      detectedGameType: null,
      detectionDetails: null,
      failure: failed(unsupported.code, unsupported.message),
    };
  }
  const entry = findEntryPoint(paths, override);
  const entryPoint = entry.ok ? entry.entryPoint : null;
  const candidates = entry.ok ? [] : entry.candidates;
  const match = detectEngine(await loadBuildView(folder, paths, entryPoint));
  const detectionDetails =
    match === null
      ? {
          gameType: 'HTML5' as const,
          confidence: 0,
          evidence: ['No entry page and no engine signature were found.'],
          entryPointCandidates: candidates.slice(0, 50),
        }
      : detectionDetailsOf(match, candidates);
  return {
    entryPoint,
    detectedGameType: match?.gameType ?? null,
    detectionDetails,
    failure: entry.ok ? null : failed(entry.code, entry.message),
  };
}
