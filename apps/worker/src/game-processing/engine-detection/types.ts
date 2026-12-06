/**
 * The shapes shared by the engine detectors (kyp/backend/game-pipeline.md section 8).
 *
 * A detector looks at a `BuildView` (the build's file paths and the start of its entry page and scripts) and
 * says which signals of its engine it found. `matchOf` turns the signals into a confidence, the same way for
 * every engine, so detectors only list what to look for.
 */
import type { GameType } from '@zappyo/validation';

export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

/** What a detector saw in a build. */
export interface EngineMatch {
  gameType: GameType;
  confidence: Confidence;
  /** Plain sentences for the admin, such as "Build/game.loader.js is a Unity loader". */
  evidence: string[];
}

/** The parts of an extracted build the detectors look at. Text is only the start of each file. */
export interface BuildView {
  /** Every file path in the build, forward slashes, no folders. */
  paths: readonly string[];
  /** The entry page's text, or `null` when the build has no entry page. */
  entryHtml: string | null;
  /** Plain `.js` files the detectors may search, main folder first. */
  scripts: readonly { path: string; text: string }[];
}

export interface EngineDetector {
  gameType: GameType;
  detect: (build: BuildView) => EngineMatch | null;
}

/**
 * One thing a detector looks for. A **strong** signal is enough on its own to name the engine (its loader
 * file, its banner); a supporting one only adds weight (a `.wasm` file, a folder name).
 */
export interface Signal {
  found: boolean;
  strong: boolean;
  evidence: string;
}

/**
 * The same rule for every engine:
 * - two signals with at least one strong one: `HIGH`;
 * - one strong signal alone: `MEDIUM`;
 * - two or more supporting signals and no strong one: `LOW`;
 * - less than that: no match.
 */
export function matchOf(gameType: GameType, signals: readonly Signal[]): EngineMatch | null {
  const found = signals.filter((signal) => signal.found);
  const strong = found.filter((signal) => signal.strong).length;
  const confidence = confidenceOf(strong, found.length);
  return confidence === undefined
    ? null
    : { gameType, confidence, evidence: found.map((signal) => signal.evidence) };
}

function confidenceOf(strong: number, total: number): Confidence | undefined {
  if (strong > 0) {
    return total >= 2 ? 'HIGH' : 'MEDIUM';
  }
  return total >= 2 ? 'LOW' : undefined;
}

/** The last part of a path: `Build/game.loader.js` is `game.loader.js`. */
export function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** The first path whose file name matches, or `undefined`. */
export function findFile(paths: readonly string[], pattern: RegExp): string | undefined {
  return paths.find((path) => pattern.test(fileNameOf(path)));
}

/** The first script whose text matches, or `undefined`. */
export function findScript(build: BuildView, pattern: RegExp): string | undefined {
  return build.scripts.find((script) => pattern.test(script.text))?.path;
}

/** A strong or supporting signal from the first path or script found, with the evidence built from it. */
export function signalFrom(
  strong: boolean,
  path: string | undefined,
  evidence: (path: string) => string,
): Signal {
  return path === undefined
    ? { found: false, strong, evidence: '' }
    : { found: true, strong, evidence: evidence(path) };
}
