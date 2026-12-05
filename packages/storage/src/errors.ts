/**
 * The one error type the package throws (kyp/backend/storage.md section 4). Callers switch on `code` and
 * decide whether to retry; they never see an S3 SDK error.
 */
export type StorageErrorCode =
  /** The object (or the multipart upload) does not exist. */
  | 'NOT_FOUND'
  /** Storage could not be reached, timed out or failed on its side. Worth retrying later. */
  | 'UNAVAILABLE'
  /** The key or the signature does not allow this. Retrying does not help. */
  | 'ACCESS_DENIED'
  /** A key, path or prefix that breaks the key rules (for example `..`). A bug or a hostile input. */
  | 'INVALID_KEY';

export class StorageError extends Error {
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'StorageError';
    this.code = code;
  }
}

const NOT_FOUND_NAMES = new Set(['NoSuchKey', 'NotFound', 'NoSuchUpload', 'NoSuchBucket']);
const ACCESS_DENIED_NAMES = new Set([
  'AccessDenied',
  'Forbidden',
  'InvalidAccessKeyId',
  'SignatureDoesNotMatch',
]);

function httpStatusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const metadata: unknown = Reflect.get(error, '$metadata');
  if (typeof metadata !== 'object' || metadata === null) {
    return undefined;
  }
  const status: unknown = Reflect.get(metadata, 'httpStatusCode');
  return typeof status === 'number' ? status : undefined;
}

/** Turn anything the S3 client throws into a `StorageError`. Messages never contain credentials. */
export function toStorageError(error: unknown, action: string): StorageError {
  if (error instanceof StorageError) {
    return error;
  }
  const name = error instanceof Error ? error.name : '';
  const status = httpStatusOf(error);
  if (NOT_FOUND_NAMES.has(name) || status === 404) {
    return new StorageError('NOT_FOUND', `${action}: not found.`, { cause: error });
  }
  if (ACCESS_DENIED_NAMES.has(name) || status === 403) {
    return new StorageError('ACCESS_DENIED', `${action}: access denied.`, { cause: error });
  }
  return new StorageError('UNAVAILABLE', `${action}: storage is not available.`, {
    cause: error,
  });
}
