/**
 * Encrypt values with the test app's key, for rows a test inserts directly (for example an enrolled
 * admin's TOTP secret).
 */
import { secretBoxFromConfig } from '#src/common/crypto/index.js';

import { TEST_ENCRYPTION_KEY } from './build-test-app.js';

const testSecretBox = secretBoxFromConfig({
  current: { version: 1, keyHex: TEST_ENCRYPTION_KEY },
  previous: [],
});

export function encryptForTest(plainText: string): string {
  return testSecretBox.encryptSecret(plainText);
}
