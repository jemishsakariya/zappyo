/**
 * Detecting the engine (kyp/backend/game-pipeline.md section 8), part of the `DETECT` stage. Advisory: the
 * result only suggests a `game_type`; the admin can always change it, and no result ever stops a build.
 */
import { open } from 'node:fs/promises';

import type { DetectionDetails } from '@zappyo/validation';

import { resolveInside } from '../zip-safety/index.js';

import { ENGINE_DETECTORS } from './registry.js';
import type { BuildView, Confidence, EngineDetector, EngineMatch } from './types.js';

/** The entry page is read up to this size: an engine's start-up code is near the top. */
export const MAX_ENTRY_HTML_BYTES = 256 * 1024;
/** Each script is read up to this size: banners are at the top, and big engines are found by name. */
export const MAX_SCRIPT_BYTES = 512 * 1024;
/** At most this many scripts are read, main folder first. */
export const MAX_SCRIPTS = 20;

/** How the confidence is saved in `detection_details.confidence` (0 to 1). */
export const CONFIDENCE_SCORES: Record<Confidence, number> = { HIGH: 0.9, MEDIUM: 0.6, LOW: 0.3 };

const RANK: Record<Confidence, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

/**
 * The best match among the detectors: the highest confidence, then the first in the registry. `null` only
 * when the build has no entry page and no engine matched.
 */
export function detectEngine(
  build: BuildView,
  detectors: readonly EngineDetector[] = ENGINE_DETECTORS,
): EngineMatch | null {
  let best: EngineMatch | null = null;
  for (const detector of detectors) {
    const match = detector.detect(build);
    if (match !== null && (best === null || RANK[match.confidence] > RANK[best.confidence])) {
      best = match;
    }
  }
  return best;
}

/** A match as saved in the build's `detection_details`. */
export function detectionDetailsOf(
  match: EngineMatch,
  entryPointCandidates: readonly string[] = [],
): DetectionDetails {
  return {
    gameType: match.gameType,
    confidence: CONFIDENCE_SCORES[match.confidence],
    evidence: match.evidence.slice(0, 50).map((line) => line.slice(0, 300)),
    entryPointCandidates: entryPointCandidates.slice(0, 50),
  };
}

/** Reads what the detectors need from an extracted build in `folder`. */
export async function loadBuildView(
  folder: string,
  paths: readonly string[],
  entryPoint: string | null,
): Promise<BuildView> {
  const scriptPaths = paths
    .filter((path) => /\.(?:js|mjs)$/iu.test(path))
    .sort((a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b))
    .slice(0, MAX_SCRIPTS);
  const scripts = [];
  for (const path of scriptPaths) {
    scripts.push({ path, text: await startOf(resolveInside(folder, path), MAX_SCRIPT_BYTES) });
  }
  return {
    paths,
    entryHtml:
      entryPoint === null
        ? null
        : await startOf(resolveInside(folder, entryPoint), MAX_ENTRY_HTML_BYTES),
    scripts,
  };
}

function depthOf(path: string): number {
  return path.split('/').length;
}

/** The first `maxBytes` of a file as text. */
async function startOf(path: string, maxBytes: number): Promise<string> {
  const handle = await open(path, 'r');
  try {
    const { size } = await handle.stat();
    const buffer = Buffer.alloc(Math.min(size, maxBytes));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await handle.close();
  }
}
