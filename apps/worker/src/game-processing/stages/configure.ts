/**
 * The `CONFIGURE` stage (kyp/backend/game-pipeline.md section 9): suggests runtime configuration from what
 * the build shows, **only where the admin has not set a value**.
 *
 * A game whose admin never saved its runtime configuration has no `game_runtime_configs` row: the stage
 * creates one with the suggestions. A game that has one keeps every value; only the memory hint is filled
 * when it is empty. Cross-origin isolation is never switched on; when a build seems to need it, the
 * processing log says so for the admin. A build that loads the Zappyo Game SDK gets the `LIFECYCLE`
 * capability suggested; ads and saved progress stay for the admin to turn on.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { GameType } from '@zappyo/validation';

import type { BuildView } from '../engine-detection/index.js';
import type { ExtractedState } from '../work-folder.js';

const MIB = 1024 * 1024;
/** Common screen shapes, for canvases whose exact ratio has a number above 99 (`1366:768`). */
const COMMON_RATIOS: readonly [number, number][] = [
  [16, 9],
  [4, 3],
  [3, 2],
  [8, 5],
  [1, 1],
  [21, 9],
  [9, 16],
  [3, 4],
  [2, 3],
  [5, 8],
];
/** How far from a common shape a canvas may be and still get it. */
const RATIO_TOLERANCE = 0.03;

/** `width:height` from the first `<canvas>` with both sizes in the entry page, or `null`. */
export function suggestAspectRatio(entryHtml: string | null): string | null {
  const canvas = /<canvas\b[^>]*>/iu.exec(entryHtml ?? '')?.[0];
  if (canvas === undefined) {
    return null;
  }
  const width = Number(/\swidth\s*=\s*["']?(\d{2,5})\b/iu.exec(canvas)?.[1]);
  const height = Number(/\sheight\s*=\s*["']?(\d{2,5})\b/iu.exec(canvas)?.[1]);
  return Number.isFinite(width) && Number.isFinite(height) ? aspectRatioOf(width, height) : null;
}

/** The simplest `w:h` (both 1 to 99) for a size, else the nearest common shape, else `null`. */
export function aspectRatioOf(width: number, height: number): string | null {
  if (width < 1 || height < 1) {
    return null;
  }
  const divisor = greatestCommonDivisor(width, height);
  const [w, h] = [width / divisor, height / divisor];
  if (w <= 99 && h <= 99) {
    return `${String(w)}:${String(h)}`;
  }
  const ratio = width / height;
  const nearest = COMMON_RATIOS.find(
    ([cw, ch]) => Math.abs(cw / ch - ratio) / ratio <= RATIO_TOLERANCE,
  );
  return nearest === undefined ? null : `${String(nearest[0])}:${String(nearest[1])}`;
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

/**
 * Unity only: the size of the `.data` and `.wasm` files in megabytes, as the stored files are. A
 * warning for phones; pre-compressed files make it an underestimate.
 */
export function memoryHintMb(
  gameType: GameType | null,
  files: ExtractedState['files'],
): number | null {
  if (gameType !== 'UNITY_WEBGL') {
    return null;
  }
  const bytes = files
    .filter((file) => /\.(?:data|wasm)(?:\.(?:br|gz|unityweb))?$/iu.test(file.path))
    .reduce((sum, file) => sum + file.sizeBytes, 0);
  return bytes === 0 ? null : Math.ceil(bytes / MIB);
}

/** Whether the build's code asks for `SharedArrayBuffer`, which needs cross-origin isolation. */
export function needsCrossOriginIsolation(build: BuildView): boolean {
  const pattern = /\bSharedArrayBuffer\b/u;
  return (
    pattern.test(build.entryHtml ?? '') || build.scripts.some((script) => pattern.test(script.text))
  );
}

/** The file name of the one-file SDK script games copy into their build (decision FE-0018). */
export const SDK_SCRIPT_NAME = 'zappyo-sdk.js';

/**
 * Whether the build loads the Zappyo Game SDK: the script file is in it (in any folder), or a script or
 * the entry page holds the SDK's hello message (the npm package bundled into the game's own code).
 */
export function loadsZappyoSdk(build: BuildView): boolean {
  const hasScriptFile = build.paths.some(
    (path) => path.split('/').at(-1)?.toLowerCase() === SDK_SCRIPT_NAME,
  );
  const hello = /\bsdk_hello\b/u;
  return (
    hasScriptFile ||
    hello.test(build.entryHtml ?? '') ||
    build.scripts.some((script) => hello.test(script.text))
  );
}

/** Applies the suggestions; returns what it did, for the processing log. */
export async function configureRuntime(
  database: DatabaseClient,
  input: {
    gameId: string;
    gameType: GameType | null;
    files: ExtractedState['files'];
    build: BuildView;
  },
): Promise<string[]> {
  const notes: string[] = [];
  const aspectRatio = suggestAspectRatio(input.build.entryHtml);
  const minMemoryMb = memoryHintMb(input.gameType, input.files);
  const usesSdk = loadsZappyoSdk(input.build);
  const existing = await database.gameRuntimeConfig.findUnique({
    where: { gameId: input.gameId },
    select: { minMemoryMb: true },
  });
  if (existing === null) {
    await database.gameRuntimeConfig.create({
      data: {
        gameId: input.gameId,
        ...(aspectRatio === null ? {} : { aspectRatio }),
        minMemoryMb,
        ...(usesSdk ? { sdkCapabilities: ['LIFECYCLE'] } : {}),
      },
    });
    notes.push(
      `Suggested the runtime configuration: aspect ratio ${aspectRatio ?? '16:9 (the default)'}${
        minMemoryMb === null ? '' : `, about ${String(minMemoryMb)} MB of memory`
      }${
        usesSdk
          ? ', the LIFECYCLE SDK capability (the build loads the Zappyo SDK; ads and saved progress are for an admin to turn on)'
          : ''
      }.`,
    );
  } else if (existing.minMemoryMb === null && minMemoryMb !== null) {
    await database.gameRuntimeConfig.update({
      where: { gameId: input.gameId },
      data: { minMemoryMb },
    });
    notes.push(`Suggested about ${String(minMemoryMb)} MB of memory.`);
  } else {
    notes.push('Kept the runtime configuration the admin set.');
  }
  if (needsCrossOriginIsolation(input.build)) {
    notes.push(
      'The build uses SharedArrayBuffer, which needs cross-origin isolation. It was not switched on; an admin can turn it on in the runtime configuration (it turns off ads around the game).',
    );
  }
  return notes;
}
