/**
 * Reads a ZIP's central directory, for the fixtures' self-check tests. It trusts nothing and checks
 * nothing: it reports what the archive says, so a test can confirm a bad fixture really is bad.
 */
import { inflateRawSync } from 'node:zlib';

export interface ZipDirectoryEntry {
  path: string;
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  /** The uncompressed size the archive declares, which may be a lie. */
  declaredSize: number;
  /** The Unix mode from the external attributes, file-type bits included. */
  unixMode: number;
  localHeaderOffset: number;
}

const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;

/** The archive's entries, or `undefined` when there is no end-of-central-directory record. */
export function readZipDirectory(archive: Buffer): ZipDirectoryEntry[] | undefined {
  const end = archive.lastIndexOf(uint32(END_OF_CENTRAL_DIRECTORY_SIGNATURE));
  if (end < 0 || end + 22 > archive.length) {
    return undefined;
  }
  const count = archive.readUInt16LE(end + 10);
  let position = archive.readUInt32LE(end + 16);
  const entries: ZipDirectoryEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (archive.readUInt32LE(position) !== CENTRAL_DIRECTORY_SIGNATURE) {
      throw new Error(`No central directory header at ${String(position)}.`);
    }
    const nameLength = archive.readUInt16LE(position + 28);
    const extraLength = archive.readUInt16LE(position + 30);
    const commentLength = archive.readUInt16LE(position + 32);
    entries.push({
      flags: archive.readUInt16LE(position + 8),
      method: archive.readUInt16LE(position + 10),
      crc: archive.readUInt32LE(position + 16),
      compressedSize: archive.readUInt32LE(position + 20),
      declaredSize: archive.readUInt32LE(position + 24),
      unixMode: archive.readUInt32LE(position + 38) >>> 16,
      localHeaderOffset: archive.readUInt32LE(position + 42),
      path: archive.toString('utf8', position + 46, position + 46 + nameLength),
    });
    position += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** The real, inflated content of one entry. */
export function readZipEntry(archive: Buffer, entry: ZipDirectoryEntry): Buffer {
  const nameLength = archive.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLength = archive.readUInt16LE(entry.localHeaderOffset + 28);
  const start = entry.localHeaderOffset + 30 + nameLength + extraLength;
  const stored = archive.subarray(start, start + entry.compressedSize);
  return entry.method === 8 ? inflateRawSync(stored) : stored;
}

function uint32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}
