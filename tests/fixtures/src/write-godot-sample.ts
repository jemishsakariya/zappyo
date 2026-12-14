/**
 * `pnpm --filter @zappyo/test-fixtures godot-sample`: builds the Godot sample (downloads and an export,
 * once per machine) and prints its path. Tests build it themselves when they first ask for it.
 */
import { godotSamplePath } from './godot-sample.js';

process.stdout.write(`${godotSamplePath()}\n`);
