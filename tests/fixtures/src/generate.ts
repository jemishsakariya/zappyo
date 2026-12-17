/**
 * Writes fixtures to `tests/fixtures/generated/` (git-ignored) when a test first asks for them.
 *
 * Each fixture is written once per process, so a changed catalogue never leaves a stale file behind. Writes
 * go to a temporary name first and are then renamed, so parallel test workers never see half a file.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { FIXTURE_NAMES, FIXTURES, type FixtureDefinition, type FixtureName } from './catalogue.js';
import { createZip } from './zip-writer.js';

/** `generated/` next to `src/` and `dist/`, so the path is the same from source and from the build. */
export const GENERATED_FOLDER = resolve(import.meta.dirname, '..', 'generated');

const writtenThisProcess = new Map<FixtureName, string>();

/** The absolute path of a fixture: an archive file, or a folder for `folder` fixtures. Writes it if needed. */
export function fixturePath(name: FixtureName): string {
  const known = writtenThisProcess.get(name);
  if (known !== undefined) {
    return known;
  }
  const definition: FixtureDefinition = FIXTURES[name];
  const target = join(GENERATED_FOLDER, name);
  mkdirSync(GENERATED_FOLDER, { recursive: true });
  if (definition.kind === 'folder') {
    writeFolder(target, definition);
  } else {
    writeFileAtomically(target, fixtureBytes(name));
  }
  writtenThisProcess.set(name, target);
  return target;
}

/** The bytes of an archive fixture, built in memory. */
export function fixtureBytes(name: FixtureName): Buffer {
  const definition: FixtureDefinition = FIXTURES[name];
  if (definition.kind === 'folder') {
    throw new Error(`${name} is a folder, not an archive.`);
  }
  const prefix = definition.prefix?.();
  const archive = createZip(definition.entries(), prefix === undefined ? {} : { prefix });
  return definition.transform === undefined ? archive : definition.transform(archive);
}

/** Writes every fixture and returns their paths, by name. */
export function writeAllFixtures(): ReadonlyMap<FixtureName, string> {
  return new Map(FIXTURE_NAMES.map((name) => [name, fixturePath(name)]));
}

function writeFileAtomically(target: string, bytes: Buffer): void {
  const temporary = `${target}.${randomUUID()}.tmp`;
  writeFileSync(temporary, bytes);
  renameSync(temporary, target);
}

function writeFolder(target: string, definition: FixtureDefinition): void {
  const temporary = `${target}.${randomUUID()}.tmp`;
  for (const file of definition.entries()) {
    const path = join(temporary, file.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, file.data ?? '');
  }
  rmSync(target, { recursive: true, force: true });
  try {
    renameSync(temporary, target);
  } catch (error) {
    // Another worker put the same folder in place between the two calls above; its copy is identical.
    rmSync(temporary, { recursive: true, force: true });
    if (!isAlreadyThere(error)) {
      throw error;
    }
  }
}

function isAlreadyThere(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOTEMPTY' || error.code === 'EEXIST')
  );
}
