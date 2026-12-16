/**
 * The storage client (kyp/backend/storage.md section 4). Every file operation of the platform goes through
 * these functions; nothing else imports the S3 client. Only standard S3 operations are used, so any
 * S3-compatible service works: anything provider-specific stays in this file.
 *
 * - Buckets are named by role (`quarantine`, `games`, `media`); the real names come from the config.
 * - Files are streamed in and out: a game file is never held in memory whole.
 * - Every failure is a `StorageError` (`NOT_FOUND`, `UNAVAILABLE`, `ACCESS_DENIED`, `INVALID_KEY`).
 * - Signed URLs are short-lived and allow one action on one key. They carry `publicEndpoint`, the address
 *   browsers reach storage at.
 */
import { Readable } from 'node:stream';

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteBucketCorsCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetBucketCorsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  ListPartsCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { BUCKETS, type BucketName, type StorageConfig } from './config.js';
import { StorageError, toStorageError } from './errors.js';
import { checkRelativePath } from './keys.js';
import { createPublicUrls, type PublicUrls } from './public-urls.js';

/** Headers stored with an object and sent as they are by the proxy (storage.md section 5). */
export interface ObjectHeaders {
  contentType: string;
  contentEncoding?: string | undefined;
  cacheControl?: string | undefined;
  contentDisposition?: string | undefined;
  /** Custom metadata such as `checksum-sha256`. Names are lowercase. */
  metadata?: Readonly<Record<string, string>> | undefined;
}

export interface ObjectInfo {
  size: number;
  etag: string;
  contentType: string | undefined;
  contentEncoding: string | undefined;
  cacheControl: string | undefined;
  contentDisposition: string | undefined;
  metadata: Record<string, string>;
}

export interface ObjectLocation {
  bucket: BucketName;
  key: string;
}

export interface UploadedPart {
  partNumber: number;
  etag: string;
  size: number;
}

/** How a signed download is answered. */
export interface SignGetObjectOptions {
  /** Sent back as `Content-Disposition`, for example `attachment; filename="game.zip"`. */
  contentDisposition?: string;
}

export interface ListedObject {
  key: string;
  size: number;
}

export type ObjectBody = Buffer | Uint8Array | string | Readable;

/** One CORS rule of a bucket: which browser origins may send which requests to it. */
export interface BucketCorsRule {
  allowedOrigins: string[];
  allowedMethods: string[];
  allowedHeaders: string[];
  exposeHeaders: string[];
  maxAgeSeconds: number;
}

export interface Storage {
  /** Begin a multipart upload; returns its upload id. */
  startMultipartUpload(bucket: BucketName, key: string, headers: ObjectHeaders): Promise<string>;
  /** A signed URL that uploads one part (`PUT`) of one upload, and nothing else. */
  signUploadPart(
    bucket: BucketName,
    key: string,
    uploadId: string,
    partNumber: number,
    expiresInSeconds?: number,
  ): Promise<string>;
  /** Parts that already arrived, in order (to resume an upload). */
  listUploadedParts(bucket: BucketName, key: string, uploadId: string): Promise<UploadedPart[]>;
  /** Finish an upload; returns the size and ETag of the whole object. */
  completeMultipartUpload(
    bucket: BucketName,
    key: string,
    uploadId: string,
    parts: ReadonlyArray<{ partNumber: number; etag: string }>,
  ): Promise<{ size: number; etag: string }>;
  /** Cancel an upload and free its parts. */
  abortMultipartUpload(bucket: BucketName, key: string, uploadId: string): Promise<void>;
  /** A signed URL that uploads one small file with exactly this content type (and length, if given). */
  signPutObject(
    bucket: BucketName,
    key: string,
    options: { contentType: string; contentLength?: number; expiresInSeconds?: number },
  ): Promise<string>;
  /** A signed URL that downloads one private file. */
  signGetObject(
    bucket: BucketName,
    key: string,
    expiresInSeconds?: number,
    options?: SignGetObjectOptions,
  ): Promise<string>;
  /** Store a file with its headers. A stream is uploaded in parts, never read into memory whole. */
  putObject(
    bucket: BucketName,
    key: string,
    body: ObjectBody,
    headers: ObjectHeaders,
  ): Promise<{ etag: string }>;
  getObjectStream(bucket: BucketName, key: string): Promise<Readable>;
  /** Size, ETag and headers, or `null` when the object does not exist. */
  headObject(bucket: BucketName, key: string): Promise<ObjectInfo | null>;
  /** Copy an object. With `headers`, the copy gets these headers instead of the source's. */
  copyObject(
    source: ObjectLocation,
    target: ObjectLocation,
    headers?: ObjectHeaders,
  ): Promise<void>;
  /** Delete one file. Deleting a file that does not exist is not an error. */
  deleteObject(bucket: BucketName, key: string): Promise<void>;
  /** Delete everything under a prefix (which must end with `/`), in batches. Returns how many. */
  deletePrefix(bucket: BucketName, prefix: string): Promise<number>;
  /** Every key under a prefix with its size, page by page. */
  listObjects(bucket: BucketName, prefix: string): AsyncIterable<ListedObject>;
  /**
   * Replace a bucket's CORS rules (for browser uploads straight to storage; `pnpm storage:bootstrap`).
   * An empty list removes them all.
   */
  setBucketCors(bucket: BucketName, rules: readonly BucketCorsRule[]): Promise<void>;
  /** A bucket's CORS rules; an empty list when it has none. */
  getBucketCors(bucket: BucketName): Promise<BucketCorsRule[]>;
  readonly publicUrls: PublicUrls;
  /** Throws `UNAVAILABLE` (or `ACCESS_DENIED`) when a bucket cannot be reached. For `/health/ready`. */
  checkStorageHealth(timeoutMs?: number): Promise<void>;
  /** Close the connections. */
  close(): void;
}

/** 15 minutes, the default lifetime of a signed URL (storage.md section 4). */
export const DEFAULT_SIGNED_URL_SECONDS = 15 * 60;
/** S3 allows at most 7 days; we never need more than a day. */
const MAX_SIGNED_URL_SECONDS = 24 * 60 * 60;
/** S3 allows part numbers 1 to 10,000. */
const MAX_PART_NUMBER = 10_000;
/** Streams are uploaded in parts of this size (S3's minimum is 5 MiB). */
const STREAM_PART_BYTES = 8 * 1024 * 1024;
/** `DeleteObjects` takes at most 1,000 keys. */
const DELETE_BATCH = 1_000;
const DEFAULT_HEALTH_TIMEOUT_MS = 2_000;

function checkKey(key: string): string {
  return checkRelativePath(key);
}

/** A prefix must end with `/`, so `games/abc/builds/1/` can never match `…/builds/10/`. */
function checkPrefix(prefix: string): string {
  if (!prefix.endsWith('/')) {
    throw new StorageError('INVALID_KEY', 'A prefix must end with "/".');
  }
  checkRelativePath(prefix.slice(0, -1));
  return prefix;
}

function checkLifetime(seconds: number): number {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_SIGNED_URL_SECONDS) {
    throw new RangeError(`A signed URL must live 1 to ${MAX_SIGNED_URL_SECONDS} seconds.`);
  }
  return seconds;
}

function checkPartNumber(partNumber: number): number {
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > MAX_PART_NUMBER) {
    throw new RangeError(`A part number must be 1 to ${MAX_PART_NUMBER}.`);
  }
  return partNumber;
}

/** The S3 request fields for our headers. */
function headerParams(headers: ObjectHeaders): {
  ContentType: string;
  ContentEncoding?: string;
  CacheControl?: string;
  ContentDisposition?: string;
  Metadata?: Record<string, string>;
} {
  return {
    ContentType: headers.contentType,
    ...(headers.contentEncoding === undefined ? {} : { ContentEncoding: headers.contentEncoding }),
    ...(headers.cacheControl === undefined ? {} : { CacheControl: headers.cacheControl }),
    ...(headers.contentDisposition === undefined
      ? {}
      : { ContentDisposition: headers.contentDisposition }),
    ...(headers.metadata === undefined ? {} : { Metadata: { ...headers.metadata } }),
  };
}

export function createStorage(config: StorageConfig): Storage {
  const makeClient = (endpoint: string): S3Client =>
    new S3Client({
      endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      // Checksums only where S3 requires them: newer default checksums are not supported everywhere,
      // and a signed URL must not carry a checksum the browser cannot know in advance.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      requestHandler: { connectionTimeout: 5_000, requestTimeout: 60_000 },
    });
  const client = makeClient(config.endpoint);
  // Signed URLs are used by browsers, so they carry the public address. Signing sends no request, so
  // this client never opens a connection.
  const signingClient =
    config.publicEndpoint === config.endpoint ? client : makeClient(config.publicEndpoint);
  const bucketName = (bucket: BucketName): string => config.buckets[bucket];

  /** Run one S3 call; any failure becomes a `StorageError` that names the action, never a secret. */
  async function run<Result>(action: string, call: () => Promise<Result>): Promise<Result> {
    try {
      return await call();
    } catch (error) {
      throw toStorageError(error, action);
    }
  }

  return {
    async startMultipartUpload(bucket, key, headers) {
      const result = await run('Start multipart upload', () =>
        client.send(
          new CreateMultipartUploadCommand({
            Bucket: bucketName(bucket),
            Key: checkKey(key),
            ...headerParams(headers),
          }),
        ),
      );
      if (result.UploadId === undefined) {
        throw new StorageError('UNAVAILABLE', 'Start multipart upload: no upload id returned.');
      }
      return result.UploadId;
    },

    async signUploadPart(
      bucket,
      key,
      uploadId,
      partNumber,
      expiresInSeconds = DEFAULT_SIGNED_URL_SECONDS,
    ) {
      const command = new UploadPartCommand({
        Bucket: bucketName(bucket),
        Key: checkKey(key),
        UploadId: uploadId,
        PartNumber: checkPartNumber(partNumber),
      });
      return run('Sign upload part', () =>
        getSignedUrl(signingClient, command, { expiresIn: checkLifetime(expiresInSeconds) }),
      );
    },

    async listUploadedParts(bucket, key, uploadId) {
      const parts: UploadedPart[] = [];
      let marker: string | undefined;
      for (;;) {
        const page = await run('List uploaded parts', () =>
          client.send(
            new ListPartsCommand({
              Bucket: bucketName(bucket),
              Key: checkKey(key),
              UploadId: uploadId,
              ...(marker === undefined ? {} : { PartNumberMarker: marker }),
            }),
          ),
        );
        for (const part of page.Parts ?? []) {
          parts.push({
            partNumber: part.PartNumber ?? 0,
            etag: part.ETag ?? '',
            size: part.Size ?? 0,
          });
        }
        if (page.IsTruncated !== true || page.NextPartNumberMarker === undefined) {
          return parts;
        }
        marker = page.NextPartNumberMarker;
      }
    },

    async completeMultipartUpload(bucket, key, uploadId, parts) {
      await run('Complete multipart upload', () =>
        client.send(
          new CompleteMultipartUploadCommand({
            Bucket: bucketName(bucket),
            Key: checkKey(key),
            UploadId: uploadId,
            MultipartUpload: {
              Parts: [...parts]
                .sort((first, second) => first.partNumber - second.partNumber)
                .map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
            },
          }),
        ),
      );
      const info = await this.headObject(bucket, key);
      if (info === null) {
        throw new StorageError('UNAVAILABLE', 'Complete multipart upload: the object is missing.');
      }
      return { size: info.size, etag: info.etag };
    },

    async abortMultipartUpload(bucket, key, uploadId) {
      await run('Abort multipart upload', () =>
        client.send(
          new AbortMultipartUploadCommand({
            Bucket: bucketName(bucket),
            Key: checkKey(key),
            UploadId: uploadId,
          }),
        ),
      );
    },

    async signPutObject(bucket, key, { contentType, contentLength, expiresInSeconds }) {
      const command = new PutObjectCommand({
        Bucket: bucketName(bucket),
        Key: checkKey(key),
        ContentType: contentType,
        ...(contentLength === undefined ? {} : { ContentLength: contentLength }),
      });
      const signed = new Set(['content-type']);
      if (contentLength !== undefined) {
        signed.add('content-length');
      }
      return run('Sign upload', () =>
        getSignedUrl(signingClient, command, {
          expiresIn: checkLifetime(expiresInSeconds ?? DEFAULT_SIGNED_URL_SECONDS),
          signableHeaders: signed,
        }),
      );
    },

    async signGetObject(bucket, key, expiresInSeconds = DEFAULT_SIGNED_URL_SECONDS, options = {}) {
      const command = new GetObjectCommand({
        Bucket: bucketName(bucket),
        Key: checkKey(key),
        ...(options.contentDisposition === undefined
          ? {}
          : { ResponseContentDisposition: options.contentDisposition }),
      });
      return run('Sign download', () =>
        getSignedUrl(signingClient, command, { expiresIn: checkLifetime(expiresInSeconds) }),
      );
    },

    async putObject(bucket, key, body, headers) {
      const params = {
        Bucket: bucketName(bucket),
        Key: checkKey(key),
        Body: body,
        ...headerParams(headers),
      };
      if (body instanceof Readable) {
        // The length of a stream is not known in advance, so it goes up in parts.
        const result = await run('Store file', () =>
          new Upload({ client, params, partSize: STREAM_PART_BYTES, queueSize: 4 }).done(),
        );
        return { etag: result.ETag ?? '' };
      }
      const result = await run('Store file', () => client.send(new PutObjectCommand(params)));
      return { etag: result.ETag ?? '' };
    },

    async getObjectStream(bucket, key) {
      const result = await run('Read file', () =>
        client.send(new GetObjectCommand({ Bucket: bucketName(bucket), Key: checkKey(key) })),
      );
      if (!(result.Body instanceof Readable)) {
        throw new StorageError('UNAVAILABLE', 'Read file: storage returned no stream.');
      }
      return result.Body;
    },

    async headObject(bucket, key) {
      try {
        const result = await client.send(
          new HeadObjectCommand({ Bucket: bucketName(bucket), Key: checkKey(key) }),
        );
        return {
          size: result.ContentLength ?? 0,
          etag: result.ETag ?? '',
          contentType: result.ContentType,
          contentEncoding: result.ContentEncoding,
          cacheControl: result.CacheControl,
          contentDisposition: result.ContentDisposition,
          metadata: result.Metadata ?? {},
        };
      } catch (error) {
        const storageError = toStorageError(error, 'Read file details');
        if (storageError.code === 'NOT_FOUND') {
          return null;
        }
        throw storageError;
      }
    },

    async copyObject(source, target, headers) {
      await run('Copy file', () =>
        client.send(
          new CopyObjectCommand({
            Bucket: bucketName(target.bucket),
            Key: checkKey(target.key),
            CopySource: `${bucketName(source.bucket)}/${checkKey(source.key).split('/').map(encodeURIComponent).join('/')}`,
            ...(headers === undefined
              ? { MetadataDirective: 'COPY' }
              : { MetadataDirective: 'REPLACE', ...headerParams(headers) }),
          }),
        ),
      );
    },

    async deleteObject(bucket, key) {
      await run('Delete file', () =>
        client.send(new DeleteObjectCommand({ Bucket: bucketName(bucket), Key: checkKey(key) })),
      );
    },

    async deletePrefix(bucket, prefix) {
      checkPrefix(prefix);
      let deleted = 0;
      let batch: string[] = [];
      const flush = async (): Promise<void> => {
        if (batch.length === 0) {
          return;
        }
        const keys = batch;
        batch = [];
        const result = await run('Delete files', () =>
          client.send(
            new DeleteObjectsCommand({
              Bucket: bucketName(bucket),
              Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
            }),
          ),
        );
        if ((result.Errors ?? []).length > 0) {
          throw new StorageError(
            'UNAVAILABLE',
            `Delete files: ${String(result.Errors?.length)} files could not be deleted.`,
          );
        }
        deleted += keys.length;
      };
      for await (const object of this.listObjects(bucket, prefix)) {
        batch.push(object.key);
        if (batch.length === DELETE_BATCH) {
          await flush();
        }
      }
      await flush();
      return deleted;
    },

    async *listObjects(bucket, prefix) {
      if (prefix !== '') {
        checkPrefix(prefix);
      }
      let token: string | undefined;
      do {
        const page = await run('List files', () =>
          client.send(
            new ListObjectsV2Command({
              Bucket: bucketName(bucket),
              Prefix: prefix,
              ...(token === undefined ? {} : { ContinuationToken: token }),
            }),
          ),
        );
        for (const object of page.Contents ?? []) {
          if (object.Key !== undefined) {
            yield { key: object.Key, size: object.Size ?? 0 };
          }
        }
        token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
      } while (token !== undefined);
    },

    publicUrls: createPublicUrls(config),

    async checkStorageHealth(timeoutMs = DEFAULT_HEALTH_TIMEOUT_MS) {
      await Promise.all(
        BUCKETS.map((bucket) =>
          run(`Check bucket ${bucket}`, () =>
            client.send(new HeadBucketCommand({ Bucket: bucketName(bucket) }), {
              abortSignal: AbortSignal.timeout(timeoutMs),
            }),
          ),
        ),
      );
    },

    async setBucketCors(bucket, rules) {
      if (rules.length === 0) {
        await run('Remove bucket CORS', () =>
          client.send(new DeleteBucketCorsCommand({ Bucket: bucketName(bucket) })),
        );
        return;
      }
      await run('Set bucket CORS', () =>
        client.send(
          new PutBucketCorsCommand({
            Bucket: bucketName(bucket),
            CORSConfiguration: {
              CORSRules: rules.map((rule) => ({
                AllowedOrigins: [...rule.allowedOrigins],
                AllowedMethods: [...rule.allowedMethods],
                AllowedHeaders: [...rule.allowedHeaders],
                ExposeHeaders: [...rule.exposeHeaders],
                MaxAgeSeconds: rule.maxAgeSeconds,
              })),
            },
          }),
        ),
      );
    },

    async getBucketCors(bucket) {
      try {
        const result = await client.send(new GetBucketCorsCommand({ Bucket: bucketName(bucket) }));
        return (result.CORSRules ?? []).map((rule) => ({
          allowedOrigins: rule.AllowedOrigins ?? [],
          allowedMethods: rule.AllowedMethods ?? [],
          allowedHeaders: rule.AllowedHeaders ?? [],
          exposeHeaders: rule.ExposeHeaders ?? [],
          maxAgeSeconds: rule.MaxAgeSeconds ?? 0,
        }));
      } catch (error) {
        // S3 answers "NoSuchCORSConfiguration" for a bucket without rules.
        if (error instanceof Error && error.name === 'NoSuchCORSConfiguration') {
          return [];
        }
        throw toStorageError(error, 'Get bucket CORS');
      }
    },

    close() {
      client.destroy();
      if (signingClient !== client) {
        signingClient.destroy();
      }
    },
  };
}
