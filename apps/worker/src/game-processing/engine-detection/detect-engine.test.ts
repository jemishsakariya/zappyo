import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { FIXTURES, fixturePath, type FixtureName } from '@zappyo/test-fixtures';
import { DetectionDetailsSchema, SETTINGS_DEFAULTS } from '@zappyo/validation';
import { afterAll, describe, expect, it } from 'vitest';

import { extractArchive } from '../stages/extract.js';

import {
  MAX_ENTRY_HTML_BYTES,
  MAX_SCRIPT_BYTES,
  MAX_SCRIPTS,
  detectEngine,
  detectionDetailsOf,
  loadBuildView,
} from './detect-engine.js';
import { findUnsupportedBuild } from './unsupported-build.js';

const scratch = mkdtempSync(join(tmpdir(), 'zappyo-detect-'));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

let made = 0;
function newFolder(): string {
  made += 1;
  return mkdtempSync(join(scratch, `${String(made)}-`));
}

async function extracted(name: FixtureName): Promise<{ folder: string; paths: string[] }> {
  const folder = newFolder();
  const result = await extractArchive(fixturePath(name), folder, SETTINGS_DEFAULTS.uploads);
  if (!result.ok) {
    throw new Error(`${name} did not extract: ${result.message}`);
  }
  return { folder, paths: result.files.map((file) => file.path) };
}

async function folderWith(files: Record<string, string>): Promise<string> {
  const folder = newFolder();
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), data);
  }
  return folder;
}

describe('engine detection with the fixtures', () => {
  it('calls the minimal game HTML5, with no false Unity match', async () => {
    const { folder, paths } = await extracted('html5-minimal.zip');
    const match = detectEngine(await loadBuildView(folder, paths, 'index.html'));
    expect(match).toMatchObject({ gameType: 'HTML5', confidence: 'LOW' });
  });

  it('recognises the raw Unity project and refuses it', async () => {
    const { paths } = await extracted('raw-unity-project.zip');
    expect(FIXTURES['raw-unity-project.zip'].expected).toMatchObject({ code: 'UNSUPPORTED_BUILD' });
    const refusal = findUnsupportedBuild(paths);
    expect(refusal?.code).toBe('UNSUPPORTED_BUILD');
    expect(refusal?.message).toMatch(/Unity project, not a game build.*WebGL/u);
  });

  it('lets every good fixture through the raw-project check', async () => {
    for (const name of [
      'html5-minimal.zip',
      'html5-nested-root.zip',
      'html5-no-index.zip',
    ] as const) {
      const { paths } = await extracted(name);
      expect(findUnsupportedBuild(paths)).toBeNull();
    }
  });
});

describe('findUnsupportedBuild', () => {
  const project = ['Assets/Main.unity', 'ProjectSettings/ProjectVersion.txt'];

  it('lets a WebGL build that ships beside its project through', () => {
    expect(findUnsupportedBuild([...project, 'index.html'])).toBeNull();
    expect(findUnsupportedBuild([...project, 'Play.HTM'])).toBeNull();
    expect(findUnsupportedBuild([...project, 'web/index.html'])).not.toBeNull();
  });

  it('needs both the Assets folder and the project version file', () => {
    expect(findUnsupportedBuild(['Assets/Main.unity'])).toBeNull();
    expect(findUnsupportedBuild(['ProjectSettings/ProjectVersion.txt'])).toBeNull();
    expect(
      findUnsupportedBuild(['game/Assets/a', 'ProjectSettings/ProjectVersion.txt']),
    ).toBeNull();
  });
});

describe('loadBuildView', () => {
  it('reads the entry page and the scripts, main folder first', async () => {
    const folder = await folderWith({
      'index.html': '<p>start</p>',
      'z.js': 'top',
      'lib/a.mjs': 'module',
      'lib/b.js.gz': 'compressed',
      'style.css': 'body{}',
    });
    const paths = ['index.html', 'lib/a.mjs', 'lib/b.js.gz', 'style.css', 'z.js'];
    expect(await loadBuildView(folder, paths, 'index.html')).toEqual({
      paths,
      entryHtml: '<p>start</p>',
      scripts: [
        { path: 'z.js', text: 'top' },
        { path: 'lib/a.mjs', text: 'module' },
      ],
    });
    expect((await loadBuildView(folder, paths, null)).entryHtml).toBeNull();
  });

  it('reads only the start of big files and at most MAX_SCRIPTS scripts', async () => {
    const files: Record<string, string> = {
      'index.html': 'h'.repeat(MAX_ENTRY_HTML_BYTES + 10),
      'big.js': 's'.repeat(MAX_SCRIPT_BYTES + 10),
    };
    for (let index = 0; index < MAX_SCRIPTS + 5; index += 1) {
      files[`more/${String(index).padStart(2, '0')}.js`] = 'x';
    }
    const folder = await folderWith(files);
    const build = await loadBuildView(folder, Object.keys(files), 'index.html');
    expect(build.entryHtml).toHaveLength(MAX_ENTRY_HTML_BYTES);
    expect(build.scripts).toHaveLength(MAX_SCRIPTS);
    expect(build.scripts[0]).toEqual({ path: 'big.js', text: 's'.repeat(MAX_SCRIPT_BYTES) });
    expect(build.scripts.at(-1)?.path).toBe('more/18.js');
  });

  it('refuses a path that leaves the build folder', async () => {
    const folder = await folderWith({ 'index.html': '' });
    await expect(loadBuildView(folder, ['../x.js'], null)).rejects.toThrow(
      /inside the build folder/u,
    );
  });
});

describe('detectionDetailsOf', () => {
  it('saves the confidence as a number and fits the schema', () => {
    const details = detectionDetailsOf(
      { gameType: 'UNITY_WEBGL', confidence: 'HIGH', evidence: ['x'.repeat(400)] },
      ['a.html'],
    );
    expect(DetectionDetailsSchema.parse(details)).toEqual({
      gameType: 'UNITY_WEBGL',
      confidence: 0.9,
      evidence: ['x'.repeat(300)],
      entryPointCandidates: ['a.html'],
    });
    expect(
      detectionDetailsOf({ gameType: 'HTML5', confidence: 'LOW', evidence: [] }).confidence,
    ).toBe(0.3);
    expect(
      detectionDetailsOf({ gameType: 'HTML5', confidence: 'MEDIUM', evidence: [] }).confidence,
    ).toBe(0.6);
  });

  it('keeps at most 50 evidence lines and candidates', () => {
    const many = Array.from({ length: 60 }, (_, index) => `${String(index)}.html`);
    const details = detectionDetailsOf(
      { gameType: 'HTML5', confidence: 'LOW', evidence: many },
      many,
    );
    expect(details.evidence).toHaveLength(50);
    expect(details.entryPointCandidates).toHaveLength(50);
  });
});
