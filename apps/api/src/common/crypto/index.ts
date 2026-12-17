/**
 * The only place in the API that uses cryptography (kyp/backend/security.md section 5). Everything else
 * imports from here; lint refuses `node:crypto` and `argon2` anywhere else in `src/`.
 */
export {
  hashPassword,
  verifyPassword,
  PASSWORD_HASH_PARAMETERS,
  type PasswordCheck,
  type PasswordHashParameters,
} from './password.js';
export {
  createSecretBox,
  secretBoxFromConfig,
  SecretDecryptionError,
  type EncryptionKey,
  type SecretBox,
} from './secret-box.js';
export { analyticsVisitorHashOf } from './analytics-visitor-hash.js';
export { deriveSecret } from './derived-key.js';
export { createIpHasher, type IpHasher } from './ip-hash.js';
export { createKeyedHasher, type KeyedHasher } from './keyed-hash.js';
export { createVoterHasher, type VoterHasher } from './voter-hash.js';
export { createTokenSigner, type SignedTokenPayload, type TokenSigner } from './signed-token.js';
export { generateToken, randomHex, randomIndex, safeEqual, sha256Hex } from './tokens.js';
export {
  createRecoveryCodes,
  createTotpSecret,
  generateTotpCode,
  hashRecoveryCode,
  matchTotpCode,
  totpUri,
} from './totp.js';
