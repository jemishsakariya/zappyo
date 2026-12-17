/**
 * A small ZIP writer for test fixtures.
 *
 * Real ZIP tools refuse to make the archives the pipeline must reject (a `../` path, a size that lies, a
 * symlink entry), so the fixtures are written byte by byte here. Only what the fixtures need is supported:
 * stored or deflated entries, data before the first entry, no ZIP64, no comments. The output is deterministic: every entry has the same
 * fixed date, so a fixture is byte-for-byte the same on every machine.
 *
 * Format reference: PKWARE APPNOTE.TXT, sections 4.3.7 (local file header), 4.3.12 (central directory
 * header) and 4.3.16 (end of central directory record).
 */
import { crc32, deflateRawSync } from 'node:zlib';

/** One file, folder or link in an archive. */
export interface ZipEntry {
  /** The path exactly as it is written into the archive. Nothing is normalised or checked. */
  path: string;
  /** The entry's content. Empty for a folder entry. */
  data?: Buffer | string;
  /** `deflate` (the default) or `store` (no compression). */
  method?: 'store' | 'deflate';
  /**
   * The Unix mode written into the entry's external attributes, including the file-type bits:
   * `0o100644` for a file (the default), `0o40755` for a folder (the default when the path ends in `/`),
   * `0o120777` for a symbolic link, whose data is the link target.
   */
  unixMode?: number;
  /** Writes this uncompressed size into the headers instead of the real one (an archive that lies). */
  declaredUncompressedSize?: number;
  /** Sets the "encrypted" flag. The data is written as it is, so no tool can read it back. */
  encrypted?: boolean;
}

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;

/** "Made by" a Unix system (3) with ZIP version 2.0, so readers take the Unix mode from the attributes. */
const VERSION_MADE_BY_UNIX = (3 << 8) | 20;
const VERSION_NEEDED = 20;

const FLAG_ENCRYPTED = 1 << 0;
/** Bit 11: the file name is UTF-8. */
const FLAG_UTF8_NAME = 1 << 11;

const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

/** 1 January 1980, 00:00, the first date the DOS format can hold. */
const FIXED_DOS_DATE = (0 << 9) | (1 << 5) | 1;
const FIXED_DOS_TIME = 0;

const FILE_MODE = 0o100644;
const FOLDER_MODE = 0o40755;

/** The headers' size fields are 32-bit, and entry counts 16-bit: beyond that a ZIP needs ZIP64. */
const MAX_32_BIT = 0xffff_ffff;
const MAX_ENTRY_COUNT = 0xffff;

export interface ZipOptions {
  /**
   * Bytes written before the first entry, such as an image or a web page. The offsets in the directory
   * count them, as `zip -A` does for a self-extracting archive, so ZIP tools still read the archive and the
   * file is two formats at once (a polyglot).
   */
  prefix?: Buffer;
}

/** Builds a ZIP archive from its entries, in the order given. */
export function createZip(entries: readonly ZipEntry[], options: ZipOptions = {}): Buffer {
  if (entries.length > MAX_ENTRY_COUNT) {
    throw new Error(`A fixture ZIP can hold at most ${String(MAX_ENTRY_COUNT)} entries.`);
  }
  const prefix = options.prefix ?? Buffer.alloc(0);
  const localParts: Buffer[] = [prefix];
  const centralParts: Buffer[] = [];
  let offset = prefix.length;

  for (const entry of entries) {
    const name = Buffer.from(entry.path, 'utf8');
    const content =
      typeof entry.data === 'string'
        ? Buffer.from(entry.data, 'utf8')
        : (entry.data ?? Buffer.alloc(0));
    const method = entry.method === 'store' ? METHOD_STORE : METHOD_DEFLATE;
    const stored = method === METHOD_DEFLATE ? deflateRawSync(content) : content;
    const header: HeaderFields = {
      flags: FLAG_UTF8_NAME | (entry.encrypted === true ? FLAG_ENCRYPTED : 0),
      method,
      crc: crc32(content),
      compressedSize: stored.length,
      uncompressedSize: entry.declaredUncompressedSize ?? content.length,
      name,
    };
    if (offset + stored.length > MAX_32_BIT) {
      throw new Error('A fixture ZIP must stay under 4 GB (no ZIP64).');
    }

    const localHeader = localFileHeader(header);
    localParts.push(localHeader, stored);

    const mode = entry.unixMode ?? (entry.path.endsWith('/') ? FOLDER_MODE : FILE_MODE);
    centralParts.push(centralDirectoryHeader(header, mode, offset));
    offset += localHeader.length + stored.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = endOfCentralDirectory(entries.length, centralDirectory.length, offset);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

interface HeaderFields {
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  name: Buffer;
}

function localFileHeader(fields: HeaderFields): Buffer {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(LOCAL_FILE_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(fields.flags, 6);
  header.writeUInt16LE(fields.method, 8);
  header.writeUInt16LE(FIXED_DOS_TIME, 10);
  header.writeUInt16LE(FIXED_DOS_DATE, 12);
  header.writeUInt32LE(fields.crc, 14);
  header.writeUInt32LE(fields.compressedSize, 18);
  header.writeUInt32LE(fields.uncompressedSize, 22);
  header.writeUInt16LE(fields.name.length, 26);
  header.writeUInt16LE(0, 28); // no extra field
  return Buffer.concat([header, fields.name]);
}

function centralDirectoryHeader(
  fields: HeaderFields,
  unixMode: number,
  localHeaderOffset: number,
): Buffer {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(CENTRAL_DIRECTORY_SIGNATURE, 0);
  header.writeUInt16LE(VERSION_MADE_BY_UNIX, 4);
  header.writeUInt16LE(VERSION_NEEDED, 6);
  header.writeUInt16LE(fields.flags, 8);
  header.writeUInt16LE(fields.method, 10);
  header.writeUInt16LE(FIXED_DOS_TIME, 12);
  header.writeUInt16LE(FIXED_DOS_DATE, 14);
  header.writeUInt32LE(fields.crc, 16);
  header.writeUInt32LE(fields.compressedSize, 20);
  header.writeUInt32LE(fields.uncompressedSize, 24);
  header.writeUInt16LE(fields.name.length, 28);
  header.writeUInt16LE(0, 30); // no extra field
  header.writeUInt16LE(0, 32); // no comment
  header.writeUInt16LE(0, 34); // disk number
  header.writeUInt16LE(0, 36); // internal attributes
  header.writeUInt32LE((unixMode << 16) >>> 0, 38); // the Unix mode sits in the high 16 bits
  header.writeUInt32LE(localHeaderOffset, 42);
  return Buffer.concat([header, fields.name]);
}

function endOfCentralDirectory(
  entryCount: number,
  directorySize: number,
  directoryOffset: number,
): Buffer {
  const record = Buffer.alloc(22);
  record.writeUInt32LE(END_OF_CENTRAL_DIRECTORY_SIGNATURE, 0);
  record.writeUInt16LE(0, 4); // this disk
  record.writeUInt16LE(0, 6); // disk where the central directory starts
  record.writeUInt16LE(entryCount, 8);
  record.writeUInt16LE(entryCount, 10);
  record.writeUInt32LE(directorySize, 12);
  record.writeUInt32LE(directoryOffset, 16);
  record.writeUInt16LE(0, 20); // no comment
  return record;
}
