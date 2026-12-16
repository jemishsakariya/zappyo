/*
 * The one place that talks to storage: a `PUT` of one part to its signed URL. Built on `XMLHttpRequest`
 * because `fetch` does not report upload progress (AD-0009).
 */
import { abortError, PartUploadError, UploadFailedError } from './errors.js';

/** Sends one part (or one file of a folder) to its signed URL and returns the `ETag`. */
export type PartSender = (part: {
  url: string;
  body: Blob;
  signal: AbortSignal;
  /** Bytes of this part sent so far. */
  onProgress: (sentBytes: number) => void;
  /** The `Content-Type` the URL was signed for; none for multipart parts. */
  contentType?: string | undefined;
}) => Promise<string>;

/** Shown when storage answers without an `ETag`: the bucket's CORS rule does not expose it. */
export const NO_ETAG_MESSAGE =
  'Storage did not confirm the upload. Its CORS rule must expose the ETag header (AD-0005).';

/** Sends a part with `XMLHttpRequest`, which, unlike `fetch`, reports upload progress. */
export const sendPartWithXhr: PartSender = ({ url, body, signal, onProgress, contentType }) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError(signal));
      return;
    }
    const request = new XMLHttpRequest();
    const abort = (): void => {
      request.abort();
    };
    const finish = (): void => {
      signal.removeEventListener('abort', abort);
    };
    request.open('PUT', url);
    if (contentType !== undefined) {
      request.setRequestHeader('Content-Type', contentType);
    }
    request.upload.addEventListener('progress', (event) => {
      onProgress(event.loaded);
    });
    request.addEventListener('load', () => {
      finish();
      if (request.status < 200 || request.status > 299) {
        reject(new PartUploadError(request.status));
        return;
      }
      const etag = request.getResponseHeader('ETag');
      if (etag === null || etag === '') {
        reject(new UploadFailedError(NO_ETAG_MESSAGE));
        return;
      }
      resolve(etag);
    });
    request.addEventListener('error', () => {
      finish();
      reject(new PartUploadError(null));
    });
    request.addEventListener('abort', () => {
      finish();
      reject(abortError(signal));
    });
    signal.addEventListener('abort', abort, { once: true });
    request.send(body);
  });
