/**
 * `pnpm fixtures`: writes every fixture to `tests/fixtures/generated/` so a person can open them.
 * Tests do not need this; they write the fixtures they use on demand.
 */
import { GENERATED_FOLDER, writeAllFixtures } from './generate.js';

const paths = writeAllFixtures();
process.stdout.write(`Wrote ${String(paths.size)} fixtures to ${GENERATED_FOLDER}\n`);
