import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  contentsOf,
  emptyFolder,
  readRecord,
  removeWorkFolder,
  resumeStageOf,
  STAGES,
  stagesFor,
  workFolderOf,
  writeRecord,
  type WorkFolderContents,
} from './work-folder.js';

const ALL: WorkFolderContents = { hasArchive: true, hasExtracted: true, hasStored: true };
const NOTHING: WorkFolderContents = { hasArchive: false, hasExtracted: false, hasStored: false };

describe('stagesFor', () => {
  it('runs every stage for a ZIP upload', () => {
    expect(stagesFor('ZIP')).toEqual([...STAGES]);
  });

  it('skips the archive stages for a folder upload', () => {
    expect(stagesFor('FOLDER')).toEqual([
      'DOWNLOAD',
      'FILE_CHECK',
      'DETECT',
      'CONFIGURE',
      'STORE',
      'FINALIZE',
    ]);
  });
});

describe('resumeStageOf', () => {
  it('starts at DOWNLOAD on a first run', () => {
    expect(resumeStageOf(null, 'ZIP', ALL)).toBe('DOWNLOAD');
    expect(resumeStageOf('DOWNLOAD', 'ZIP', ALL)).toBe('DOWNLOAD');
  });

  it('runs the saved stage again when its inputs are still there', () => {
    for (const stage of STAGES) {
      expect(resumeStageOf(stage, 'ZIP', ALL)).toBe(stage);
    }
  });

  it('goes back to DOWNLOAD when an archive stage lost the archive', () => {
    for (const stage of ['ARCHIVE_CHECK', 'MALWARE_SCAN', 'EXTRACT'] as const) {
      expect(resumeStageOf(stage, 'ZIP', { ...ALL, hasArchive: false })).toBe('DOWNLOAD');
    }
  });

  it('never resumes a folder upload at an archive stage', () => {
    expect(resumeStageOf('EXTRACT', 'FOLDER', ALL)).toBe('DOWNLOAD');
  });

  it('goes back to DOWNLOAD when a later stage lost the extracted files', () => {
    for (const stage of ['FILE_CHECK', 'DETECT', 'CONFIGURE', 'STORE', 'FINALIZE'] as const) {
      expect(resumeStageOf(stage, 'ZIP', { ...ALL, hasExtracted: false })).toBe('DOWNLOAD');
      expect(resumeStageOf(stage, 'FOLDER', NOTHING)).toBe('DOWNLOAD');
    }
  });

  it('goes back to STORE when FINALIZE lost the stored list', () => {
    expect(resumeStageOf('FINALIZE', 'ZIP', { ...ALL, hasStored: false })).toBe('STORE');
    expect(resumeStageOf('STORE', 'ZIP', { ...ALL, hasStored: false })).toBe('STORE');
  });
});

describe('the work folder', () => {
  let tempDir = '';
  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'zappyo-work-folder-'));
  });
  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  const BUILD_ID = '0190f0f0-0000-7000-8000-00000000000a';
  const Record = z.object({ files: z.array(z.string()) });

  it('keeps every build in its own folder', () => {
    const work = workFolderOf(tempDir, BUILD_ID);
    expect(work.root).toBe(join(tempDir, 'builds', BUILD_ID));
    expect(work.archive).toBe(join(work.root, 'upload.zip'));
    expect(work.files).toBe(join(work.root, 'files'));
    expect(work.extracted).toBe(join(work.root, 'extracted.json'));
    expect(work.stored).toBe(join(work.root, 'stored.json'));
  });

  it('writes and reads records, and reads a missing or broken one as null', async () => {
    const work = workFolderOf(tempDir, BUILD_ID);
    expect(await readRecord(work.extracted, Record)).toBeNull();
    await emptyFolder(work.root);
    await writeRecord(work.extracted, { files: ['index.html'] });
    expect(await readRecord(work.extracted, Record)).toEqual({ files: ['index.html'] });
    expect(JSON.parse(await readFile(work.extracted, 'utf8'))).toEqual({ files: ['index.html'] });

    await writeFile(work.stored, '{ not json');
    expect(await readRecord(work.stored, Record)).toBeNull();
    await writeFile(work.stored, '{ "files": [1] }');
    expect(await readRecord(work.stored, Record)).toBeNull();
  });

  it('says which inputs are there, and empties and removes the folder', async () => {
    const work = workFolderOf(tempDir, BUILD_ID);
    expect(await contentsOf(work)).toEqual(NOTHING);
    await emptyFolder(work.root);
    await writeFile(work.archive, 'zip');
    await writeRecord(work.extracted, { files: [], skipped: [], strippedRoot: null });
    await writeRecord(work.stored, { files: [] });
    expect(await contentsOf(work)).toEqual(ALL);

    await emptyFolder(work.root);
    expect(await contentsOf(work)).toEqual(NOTHING);
    await removeWorkFolder(work);
    await removeWorkFolder(work);
    await expect(readFile(work.archive)).rejects.toThrow();
  });
});
