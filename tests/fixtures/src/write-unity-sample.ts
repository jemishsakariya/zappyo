/**
 * `pnpm --filter @zappyo/test-fixtures unity-sample`: downloads and checks the Unity sample (once per
 * machine) and prints its path. Tests fetch it themselves when they first ask for it.
 */
import { unitySamplePath } from './unity-sample.js';

process.stdout.write(`${unitySamplePath()}\n`);
