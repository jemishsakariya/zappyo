/**
 * Every generated fixture, what it contains, and what the build pipeline must make of it
 * (kyp/backend/testing.md section 3, kyp/backend/game-pipeline.md sections 5–7).
 */
import type { BuildErrorCode, BuildProcessingStage } from '@zappyo/validation';

import {
  eicarTestFile,
  fakeWindowsExecutable,
  minimalGameFiles,
  solidColourPng,
} from './content.js';
import { exampleGameFiles } from './examples.js';
import { gameHeaderSamples } from './header-samples.js';
import { npmSampleFiles, threadedSampleFiles } from './samples.js';
import { createZip, type ZipEntry } from './zip-writer.js';

/** The error codes a build can end with, from the build contract (kyp/backend/game-pipeline.md section 14). */
export type { BuildErrorCode };

/** The pipeline stage where a fixture must stop (kyp/backend/game-pipeline.md section 5). */
export type BuildStage = Extract<
  BuildProcessingStage,
  'ARCHIVE_CHECK' | 'MALWARE_SCAN' | 'EXTRACT' | 'FILE_CHECK' | 'DETECT'
>;

/** What the pipeline must make of a fixture, with the default limits. */
export type ExpectedOutcome =
  | { status: 'READY'; entryPoint: string }
  | { status: 'REJECTED' | 'FAILED'; code: BuildErrorCode; stage: BuildStage };

export interface FixtureDefinition {
  /** What the fixture is and why it exists. */
  description: string;
  expected: ExpectedOutcome;
  /** `zip` fixtures are one archive; `folder` fixtures are a folder tree, as a browser folder upload sends it. */
  kind: 'zip' | 'folder';
  /** The archive's entries, or the folder's files. */
  entries: () => ZipEntry[];
  /** Bytes in front of the archive, counted in its offsets: the file is also an image or a page. */
  prefix?: () => Buffer;
  /** Changes the finished archive's bytes, for fixtures that are broken on purpose. */
  transform?: (archive: Buffer) => Buffer;
}

/** Bigger than the 20,000-file limit by one. */
const TOO_MANY_FILES_COUNT = 20_001;
/** 10 MB of zeros deflates to about 10 KB: a ratio near 1,000:1, ten times the 100:1 limit. */
const BOMB_SIZE = 10 * 1024 * 1024;
/** The lying entry says 1 KB but holds 4 MB. */
const LYING_DECLARED_SIZE = 1024;
const LYING_REAL_SIZE = 4 * 1024 * 1024;
/** Twenty times the 20-level depth limit, while the whole path stays under the 1,024-byte limit. */
const DEEP_NESTING_LEVELS = 400;
/** Near the 65,535 bytes a ZIP name can hold, far over the 255-byte name limit. */
const HUGE_NAME_BYTES = 60_000;

/** A web page with a script, which a browser shows if the file is opened as HTML. */
const POLYGLOT_PAGE = `<!doctype html><html><body><script>document.title = 'also a page';</script>
<!-- the ZIP archive follows; browsers show its bytes as text -->
`;

const READY: ExpectedOutcome = { status: 'READY', entryPoint: 'index.html' };

function rejected(code: BuildErrorCode, stage: BuildStage): ExpectedOutcome {
  return { status: 'REJECTED', code, stage };
}

function failed(code: BuildErrorCode, stage: BuildStage): ExpectedOutcome {
  return { status: 'FAILED', code, stage };
}

/** The minimal game plus one more entry: each bad archive is otherwise a good build, so only one rule can fire. */
function minimalGameWith(...extra: ZipEntry[]): ZipEntry[] {
  return [...minimalGameFiles(), ...extra];
}

export const FIXTURES = {
  // Good builds
  'html5-minimal.zip': {
    description: '`index.html`, one script and one image. The fastest happy path.',
    expected: READY,
    kind: 'zip',
    entries: () => minimalGameFiles(),
  },
  'html5-nested-root.zip': {
    description: 'The minimal game inside one top-level folder, as many ZIP tools pack a folder.',
    expected: READY,
    kind: 'zip',
    entries: () => [
      { path: 'racing-game/' },
      ...minimalGameFiles().map((file) => ({ ...file, path: `racing-game/${file.path}` })),
    ],
  },
  'html5-no-index.zip': {
    description: 'Two HTML files and no `index.html`, so the admin must choose the entry point.',
    expected: failed('ENTRY_POINT_NOT_FOUND', 'DETECT'),
    kind: 'zip',
    entries: () =>
      minimalGameFiles().flatMap((file) =>
        file.path === 'index.html'
          ? [
              { ...file, path: 'game.html' },
              { ...file, path: 'menu.html' },
            ]
          : [file],
      ),
  },
  'html5-with-os-leftovers.zip': {
    description:
      'The minimal game plus `__MACOSX/` and `.DS_Store` entries, which are skipped silently.',
    expected: READY,
    kind: 'zip',
    entries: () =>
      minimalGameWith(
        { path: '__MACOSX/._index.html', data: Buffer.alloc(82) },
        { path: '.DS_Store', data: Buffer.alloc(64) },
      ),
  },
  'game-header-samples.zip': {
    description:
      'The minimal game plus one sample of every file type in the game header table, pre-compressed ones included (P2-PL-04).',
    expected: READY,
    kind: 'zip',
    entries: () =>
      minimalGameWith(
        ...gameHeaderSamples().map((sample) => ({
          path: sample.path,
          data: sample.data,
          method: 'store' as const,
        })),
      ),
  },
  'example-canvas-sdk.zip': {
    description:
      'The HTML5 Canvas example game with the Game SDK (`packages/game-sdk/examples/canvas-sdk`).',
    expected: READY,
    kind: 'zip',
    entries: () => exampleGameFiles('canvas-sdk'),
  },
  'example-canvas-plain.zip': {
    description: 'The same HTML5 Canvas game without the SDK.',
    expected: READY,
    kind: 'zip',
    entries: () => exampleGameFiles('canvas-plain'),
  },
  'example-phaser-sdk.zip': {
    description:
      'The Phaser example game with the Game SDK, Phaser in `lib/phaser.min.js` (`packages/game-sdk/examples/phaser-sdk`).',
    expected: READY,
    kind: 'zip',
    entries: () => exampleGameFiles('phaser-sdk'),
  },
  'example-phaser-plain.zip': {
    description: 'The same Phaser game without the SDK.',
    expected: READY,
    kind: 'zip',
    entries: () => exampleGameFiles('phaser-plain'),
  },
  'sample-threejs-cubes.zip': {
    description:
      'A small Three.js game of ours (`samples/threejs-cubes`), Three.js copied in from its npm package.',
    expected: READY,
    kind: 'zip',
    entries: () => npmSampleFiles('threejs-cubes'),
  },
  'sample-playcanvas-orbs.zip': {
    description:
      'A small PlayCanvas engine game of ours (`samples/playcanvas-orbs`), the engine copied in from its npm package.',
    expected: READY,
    kind: 'zip',
    entries: () => npmSampleFiles('playcanvas-orbs'),
  },
  'sample-threaded-worker.zip': {
    description:
      'A threaded game of ours (`samples/threaded-worker`): the page and a worker share memory through `SharedArrayBuffer` and `Atomics`, and the page reports `crossOriginIsolated` and what the worker wrote (P8-FE-12).',
    expected: READY,
    kind: 'zip',
    entries: () => threadedSampleFiles(),
  },
  'folder-upload': {
    description: 'The minimal game as a folder tree, for the folder-upload path.',
    expected: READY,
    kind: 'folder',
    entries: () => minimalGameFiles(),
  },

  // Malicious archives
  'evil-path-traversal.zip': {
    description: 'An entry named `../../etc/passwd` that would land outside the extraction folder.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () =>
      minimalGameWith({ path: '../../etc/passwd', data: 'root:x:0:0::/root:/bin/sh\n' }),
  },
  'evil-absolute-path.zip': {
    description: 'An entry with an absolute path, `/tmp/zappyo-evil.txt`.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: '/tmp/zappyo-evil.txt', data: 'evil\n' }),
  },
  'evil-drive-letter.zip': {
    description: 'An entry with a Windows drive letter, `C:/zappyo-evil.txt`.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'C:/zappyo-evil.txt', data: 'evil\n' }),
  },
  'evil-backslash-path.zip': {
    description: 'An entry that uses backslashes as separators, `js\\extra.js`.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'js\\extra.js', data: '// extra\n' }),
  },
  'evil-symlink.zip': {
    description: 'A symbolic link entry (Unix mode 0o120777) pointing at `/etc/passwd`.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () =>
      minimalGameWith({
        path: 'img/passwd',
        data: '/etc/passwd',
        unixMode: 0o120777,
        method: 'store',
      }),
  },
  'evil-duplicate-paths.zip': {
    description: 'The same path, `js/game.js`, twice.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'js/game.js', data: '// the second copy\n' }),
  },
  'evil-duplicate-paths-case.zip': {
    description: '`js/game.js` and `JS/Game.js`: the same path on a case-insensitive file system.',
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'JS/Game.js', data: '// the other case\n' }),
  },
  'evil-zip-bomb.zip': {
    description: 'A tiny archive whose one entry inflates to 10 MB of zeros (ratio near 1,000:1).',
    expected: rejected('ZIP_BOMB_SUSPECTED', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'data/level.bin', data: Buffer.alloc(BOMB_SIZE) }),
  },
  'evil-lying-sizes.zip': {
    description:
      'An entry whose headers say 1 KB but whose data inflates to 4 MB. The directory looks safe, so only counting real bytes while extracting catches it.',
    expected: rejected('ZIP_BOMB_SUSPECTED', 'EXTRACT'),
    kind: 'zip',
    entries: () =>
      minimalGameWith({
        path: 'data/level.bin',
        data: Buffer.alloc(LYING_REAL_SIZE),
        declaredUncompressedSize: LYING_DECLARED_SIZE,
      }),
  },
  'evil-too-many-files.zip': {
    description: `${String(TOO_MANY_FILES_COUNT)} entries, one more than the file-count limit.`,
    expected: rejected('TOO_MANY_FILES', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => {
      const game = minimalGameFiles();
      const filler = Array.from({ length: TOO_MANY_FILES_COUNT - game.length }, (_, index) => ({
        path: `tiles/${String(index)}.txt`,
        data: '',
        method: 'store' as const,
      }));
      return [...game, ...filler];
    },
  },
  'evil-php-inside.zip': {
    description: 'A server-side script, `api/shell.php`, inside an otherwise good game.',
    expected: rejected('UNSAFE_FILE_TYPE', 'FILE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'api/shell.php', data: '<?php echo "fixture"; ?>\n' }),
  },
  'evil-exe-renamed.zip': {
    description:
      'A Windows program header saved as `img/sprite.png`: refused by its magic bytes, whatever its name.',
    expected: rejected('UNSAFE_FILE_TYPE', 'FILE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'img/sprite.png', data: fakeWindowsExecutable() }),
  },
  'evil-eicar.zip': {
    description: 'The EICAR antivirus test file, which ClamAV reports as infected. Harmless.',
    expected: rejected('MALWARE_DETECTED', 'MALWARE_SCAN'),
    kind: 'zip',
    entries: () => minimalGameWith({ path: 'eicar.com', data: eicarTestFile(), method: 'store' }),
  },
  'evil-nested-zip-only.zip': {
    description:
      'An archive whose only content is another archive (the minimal game). Nested archives are never extracted.',
    expected: rejected('UNSAFE_FILE_TYPE', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => [{ path: 'game.zip', data: createZip(minimalGameFiles()), method: 'store' }],
  },

  'evil-deep-nesting.zip': {
    description: `A file ${String(DEEP_NESTING_LEVELS)} folders deep (\`n/n/…/deep.js\`), twenty times the depth limit.`,
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () =>
      minimalGameWith({ path: `${'n/'.repeat(DEEP_NESTING_LEVELS)}deep.js`, data: '' }),
  },
  'evil-huge-file-name.zip': {
    description: `A file whose name is ${String(HUGE_NAME_BYTES)} bytes long, far over the 255-byte name limit.`,
    expected: rejected('UNSAFE_PATH', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () =>
      minimalGameWith({ path: `js/${'a'.repeat(HUGE_NAME_BYTES - 6)}.js`, data: '// long\n' }),
  },
  'polyglot-image-zip.zip': {
    description:
      'A valid PNG image with the minimal game as a ZIP behind it: an image to an image viewer, an archive to ZIP tools.',
    expected: failed('INVALID_ARCHIVE', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameFiles(),
    prefix: () => solidColourPng(4, 4, [255, 0, 0, 255]),
  },
  'polyglot-html-zip.zip': {
    description:
      'A web page with a script, with the minimal game as a ZIP behind it: a page to a browser, an archive to ZIP tools.',
    expected: failed('INVALID_ARCHIVE', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameFiles(),
    prefix: () => Buffer.from(POLYGLOT_PAGE, 'utf8'),
  },

  // Broken archives and unsupported builds
  'broken-truncated.zip': {
    description:
      'The minimal game with the second half of the file cut off, so the ZIP directory is missing.',
    expected: failed('INVALID_ARCHIVE', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => minimalGameFiles(),
    transform: (archive) => archive.subarray(0, Math.floor(archive.length / 2)),
  },
  'not-a-zip.zip': {
    description: 'A text file named `.zip`.',
    expected: failed('INVALID_ARCHIVE', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () => [],
    transform: () => Buffer.from('This is a text file, not a ZIP archive.\n', 'utf8'),
  },
  'encrypted.zip': {
    description: 'The minimal game with every entry marked as encrypted.',
    expected: failed('INVALID_ARCHIVE', 'ARCHIVE_CHECK'),
    kind: 'zip',
    entries: () =>
      minimalGameFiles().map((file) => ({ ...file, method: 'store' as const, encrypted: true })),
  },
  'raw-unity-project.zip': {
    description:
      'A Unity project folder (`Assets/`, `ProjectSettings/`) instead of a WebGL export.',
    expected: failed('UNSUPPORTED_BUILD', 'DETECT'),
    kind: 'zip',
    entries: () => [
      { path: 'Assets/Scenes/Main.unity', data: '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n' },
      { path: 'Assets/Scripts/Player.cs', data: 'public class Player {}\n' },
      { path: 'Packages/manifest.json', data: '{ "dependencies": {} }\n' },
      { path: 'ProjectSettings/ProjectVersion.txt', data: 'm_EditorVersion: 6000.0.0f1\n' },
    ],
  },
} satisfies Record<string, FixtureDefinition>;

export type FixtureName = keyof typeof FIXTURES;

export function isFixtureName(name: string): name is FixtureName {
  return Object.hasOwn(FIXTURES, name);
}

/** Every fixture's name, in catalogue order. */
export const FIXTURE_NAMES: readonly FixtureName[] = Object.keys(FIXTURES).filter(isFixtureName);
