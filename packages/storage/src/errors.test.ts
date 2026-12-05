import { describe, expect, it } from 'vitest';

import { StorageError, toStorageError } from './errors.js';

function s3Error(name: string, status?: number): Error {
  const error = new Error('raw S3 message');
  error.name = name;
  if (status !== undefined) {
    Reflect.set(error, '$metadata', { httpStatusCode: status });
  }
  return error;
}

describe('toStorageError', () => {
  it('maps S3 errors to our three codes', () => {
    expect(toStorageError(s3Error('NoSuchKey'), 'Read').code).toBe('NOT_FOUND');
    expect(toStorageError(s3Error('Unknown', 404), 'Read').code).toBe('NOT_FOUND');
    expect(toStorageError(s3Error('AccessDenied'), 'Read').code).toBe('ACCESS_DENIED');
    expect(toStorageError(s3Error('Unknown', 403), 'Read').code).toBe('ACCESS_DENIED');
    expect(toStorageError(s3Error('InternalError', 500), 'Read').code).toBe('UNAVAILABLE');
    expect(toStorageError(new TypeError('fetch failed'), 'Read').code).toBe('UNAVAILABLE');
  });

  it('names the action, keeps the original as the cause and passes ours through', () => {
    const original = s3Error('NoSuchKey');
    const mapped = toStorageError(original, 'Read file');
    expect(mapped.message).toBe('Read file: not found.');
    expect(mapped.cause).toBe(original);
    const ours = new StorageError('INVALID_KEY', 'bad');
    expect(toStorageError(ours, 'Read')).toBe(ours);
  });
});
