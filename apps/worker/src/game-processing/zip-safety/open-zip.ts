/**
 * Opens a game archive the one way the worker reads ZIPs (kyp/backend/decisions/BE-0009): entries one at a
 * time, names as raw bytes (yauzl's own decoding would quietly turn backslashes into slashes), and no size
 * matching inside yauzl, because our own code judges the declared sizes and counts the real bytes.
 */
import { open, type ZipFile } from 'yauzl';

export function openZip(archivePath: string): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    open(
      archivePath,
      { lazyEntries: true, autoClose: false, decodeStrings: false, validateEntrySizes: false },
      (error, zip) => {
        if (error === null) {
          resolve(zip);
        } else {
          reject(error);
        }
      },
    );
  });
}
