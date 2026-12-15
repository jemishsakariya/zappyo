/**
 * `pnpm --filter @zappyo/test-fixtures unity-sample`: downloads and checks the Unity sample, re-packs its Gzip
 * and uncompressed variants (once per machine) and prints their paths. Tests make them when they first ask.
 */
import { UNITY_SAMPLE_COMPRESSIONS, unitySamplePath } from './unity-sample.js';

for (const compression of UNITY_SAMPLE_COMPRESSIONS) {
  process.stdout.write(`${compression}: ${unitySamplePath(compression)}\n`);
}
