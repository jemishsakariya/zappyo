/**
 * Test fixtures for the game build pipeline: good builds and deliberately bad archives, generated on
 * demand into the git-ignored `generated/` folder (kyp/backend/testing.md section 3).
 *
 * ```ts
 * import { FIXTURES, fixturePath } from '@zappyo/test-fixtures';
 * const archive = fixturePath('evil-zip-bomb.zip');
 * expect(result.errorCode).toBe(FIXTURES['evil-zip-bomb.zip'].expected.code);
 * ```
 */
export {
  FIXTURE_NAMES,
  FIXTURES,
  isFixtureName,
  type BuildErrorCode,
  type BuildStage,
  type ExpectedOutcome,
  type FixtureDefinition,
  type FixtureName,
} from './catalogue.js';
export {
  EICAR_SHA256,
  eicarTestFile,
  fakeWindowsExecutable,
  minimalGameFiles,
  solidColourPng,
} from './content.js';
export {
  gameHeaderSamples,
  IMMUTABLE_CACHE,
  PRECOMPRESSED_CACHE,
  type GameHeaderSample,
} from './header-samples.js';
export { EXAMPLE_NAMES, EXAMPLES_FOLDER, exampleGameFiles, type ExampleName } from './examples.js';
export { fixtureBytes, fixturePath, GENERATED_FOLDER, writeAllFixtures } from './generate.js';
export { GODOT_SAMPLE_SUPPORTED, GODOT_VERSION, godotSamplePath } from './godot-sample.js';
export {
  npmSampleFiles,
  SAMPLES_FOLDER,
  threadedSampleFiles,
  type NpmSampleName,
} from './samples.js';
export {
  UNITY_SAMPLE_COMPRESSIONS,
  UNITY_SAMPLE_FILES,
  UNITY_SAMPLE_VERSION,
  unitySampleFiles,
  unitySamplePath,
  type UnitySampleCompression,
  type UnitySampleFiles,
} from './unity-sample.js';
export { readZipDirectory, readZipEntry, type ZipDirectoryEntry } from './read-zip.js';
export { createZip, type ZipEntry } from './zip-writer.js';
export {
  findUnsafeRichText,
  HOSTILE_RICH_TEXT,
  type HostileRichTextCase,
} from './hostile-rich-text.js';
export { startFaultProxy, type FaultProxy } from './fault-proxy.js';
