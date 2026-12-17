/**
 * Talks to the ClamAV daemon (clamd) over TCP (kyp/backend/game-pipeline.md section 6, "Malware scan").
 *
 * Files are streamed with the `INSTREAM` command, so clamd never needs to see our disk. There are three
 * answers, and "the scanner could not answer" is never read as clean (kyp/security.md, "fail closed"):
 *
 * - `CLEAN` or `INFECTED` with the signature name;
 * - `ScannerUnavailableError`: no connection, a timeout or an answer we do not understand. Worth retrying;
 * - `ScanLimitError`: clamd refused because the file is bigger than its limits. Retrying cannot help.
 *
 * Protocol: https://docs.clamav.net/manual/Usage/Scanning.html#clamd — `z` commands end with a NUL byte;
 * `INSTREAM` data goes in chunks, each led by its length as a 4-byte big-endian number, and a zero length
 * ends the stream.
 */
import { createReadStream } from 'node:fs';
import { once } from 'node:events';
import { connect, type Socket } from 'node:net';

export interface ClamavConfig {
  host: string;
  port: number;
  /** How long one command may take, the scan included. */
  timeoutMs?: number;
}

export type ScanVerdict = { status: 'CLEAN' } | { status: 'INFECTED'; signature: string };

/** The scanner did not give a usable answer. Never clean; retry later. */
export class ScannerUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ScannerUnavailableError';
  }
}

/** The file is bigger than the scanner's limits, so it was not scanned in full. Never clean. */
export class ScanLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScanLimitError';
  }
}

/** What clamd's `VERSION` command tells: its engine and the signature database it loaded (P8-BE-05). */
export interface ClamavVersion {
  /** `1.4.1` */
  engine: string;
  /** The daily database's number, `null` when clamd loaded none. */
  signaturesVersion: number | null;
  /** When that database was built (read as UTC, the containers' time zone); `null` when none is loaded. */
  signaturesBuiltAt: Date | null;
}

export interface ClamavClient {
  /** Resolves when clamd answers `PONG`; for the readiness check. */
  ping(): Promise<void>;
  /** The engine and signature database clamd runs with; for the operations health check (P8-BE-12). */
  version(): Promise<ClamavVersion>;
  scanStream(source: AsyncIterable<Buffer>): Promise<ScanVerdict>;
  scanFile(path: string): Promise<ScanVerdict>;
}

/** A scan of a 2 GB stream on a small server takes minutes. */
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
/** Each `INSTREAM` chunk; clamd reads them into memory one at a time. */
const CHUNK_BYTES = 64 * 1024;
/** What clamd reports, with `AlertExceedsMax`, for a file over one of its limits. */
const LIMIT_SIGNATURE_PREFIX = 'Heuristics.Limits.Exceeded';

export function createClamavClient(config: ClamavConfig): ClamavClient {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function ping(): Promise<void> {
    const answer = await command(config, timeoutMs, async (socket) => {
      await write(socket, Buffer.from('zPING\0'));
    });
    if (answer !== 'PONG') {
      throw new ScannerUnavailableError(`ClamAV answered ${JSON.stringify(answer)} to PING.`);
    }
  }

  async function version(): Promise<ClamavVersion> {
    const answer = await command(config, timeoutMs, async (socket) => {
      await write(socket, Buffer.from('zVERSION\0'));
    });
    return versionOf(answer);
  }

  async function scanStream(source: AsyncIterable<Buffer>): Promise<ScanVerdict> {
    const answer = await command(config, timeoutMs, async (socket) => {
      await write(socket, Buffer.from('zINSTREAM\0'));
      for await (const chunk of source) {
        for (let offset = 0; offset < chunk.length; offset += CHUNK_BYTES) {
          const piece = chunk.subarray(offset, offset + CHUNK_BYTES);
          const length = Buffer.alloc(4);
          length.writeUInt32BE(piece.length);
          await write(socket, Buffer.concat([length, piece]));
        }
      }
      await write(socket, Buffer.alloc(4));
    });
    return verdictOf(answer);
  }

  return {
    ping,
    version,
    scanStream,
    scanFile: (path) => scanStream(createReadStream(path)),
  };
}

/** Reads clamd's answer to one `INSTREAM`. Exported for tests of the answers clamd rarely gives. */
export function verdictOf(answer: string): ScanVerdict {
  if (answer === 'stream: OK') {
    return { status: 'CLEAN' };
  }
  const found = /^stream: (.+) FOUND$/u.exec(answer);
  const signature = found?.[1];
  if (signature !== undefined) {
    if (signature.startsWith(LIMIT_SIGNATURE_PREFIX)) {
      throw new ScanLimitError(`The file is larger than the scanner's limits (${signature}).`);
    }
    return { status: 'INFECTED', signature };
  }
  if (/size limit exceeded/iu.test(answer)) {
    throw new ScanLimitError("The file is larger than the scanner's stream limit.");
  }
  throw new ScannerUnavailableError(
    `ClamAV gave an answer we do not understand: ${JSON.stringify(answer.slice(0, 200))}.`,
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `Tue Dec 16 08:23:02 2026` (C's `ctime` format) as a UTC time; `null` when it is not one. */
function ctimeOf(text: string): Date | null {
  const parts = /^\w{3} (\w{3}) +(\d{1,2}) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/u.exec(text.trim());
  if (parts === null) {
    return null;
  }
  const [, month = '', day, hours, minutes, seconds, year] = parts;
  const monthIndex = MONTHS.indexOf(month);
  if (monthIndex === -1) {
    return null;
  }
  return new Date(
    Date.UTC(
      Number(year),
      monthIndex,
      Number(day),
      Number(hours),
      Number(minutes),
      Number(seconds),
    ),
  );
}

/**
 * Reads clamd's answer to `VERSION`: `ClamAV 1.4.1/27482/Tue Dec 16 08:23:02 2026`, or `ClamAV 1.4.1`
 * when no signature database is loaded. Exported for tests.
 */
export function versionOf(answer: string): ClamavVersion {
  const parts = /^ClamAV ([^/\s]+)(?:\/(\d+)\/(.+))?$/u.exec(answer);
  const engine = parts?.[1];
  if (parts === null || engine === undefined) {
    throw new ScannerUnavailableError(
      `ClamAV gave a version we do not understand: ${JSON.stringify(answer.slice(0, 200))}.`,
    );
  }
  const signaturesVersion = parts[2] === undefined ? null : Number(parts[2]);
  const signaturesBuiltAt = parts[3] === undefined ? null : ctimeOf(parts[3]);
  return { engine, signaturesVersion, signaturesBuiltAt };
}

/**
 * Opens a connection, sends a command with `send`, and returns clamd's whole answer without its trailing
 * NUL. clamd may answer and close early (a limit was passed), so a failed write still returns the answer
 * when there is one.
 */
async function command(
  config: ClamavConfig,
  timeoutMs: number,
  send: (socket: Socket) => Promise<void>,
): Promise<string> {
  const socket = connect({ host: config.host, port: config.port });
  socket.setTimeout(timeoutMs, () => {
    socket.destroy(new Error(`no answer within ${String(timeoutMs)} ms`));
  });
  const chunks: Buffer[] = [];
  socket.on('data', (chunk: Buffer) => chunks.push(chunk));
  let failure: unknown;
  socket.on('error', (error) => {
    failure ??= error;
  });
  // A plain listener: `once()` would reject on the 'error' that comes before 'close'.
  const closed = new Promise<void>((resolve) => {
    socket.once('close', () => {
      resolve();
    });
  });
  try {
    await once(socket, 'connect');
    await send(socket);
    socket.end();
  } catch (error) {
    failure ??= error;
    socket.destroy();
  }
  await closed;
  const answer = Buffer.concat(chunks).toString('utf8').replace(/\0+$/u, '').trim();
  if (answer === '') {
    const reason = failure instanceof Error ? failure.message : 'no answer';
    throw new ScannerUnavailableError(
      `ClamAV at ${config.host}:${String(config.port)} did not answer: ${reason}.`,
      {
        cause: failure,
      },
    );
  }
  return answer;
}

/**
 * Writes and waits while the socket's buffer is full, so a big file never piles up in memory. A connection
 * that closes while we wait (clamd stopped in the middle of a scan) ends the wait with an error: a closed
 * socket never drains, so waiting for `drain` alone would hang the scan for good (P8-BE-10 failure drill).
 */
async function write(socket: Socket, data: Buffer): Promise<void> {
  if (socket.destroyed) {
    throw new Error('the connection closed while sending');
  }
  if (socket.write(data)) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const stop = (): void => {
      socket.off('drain', onDrain);
      socket.off('close', onClose);
    };
    const onDrain = (): void => {
      stop();
      resolve();
    };
    const onClose = (): void => {
      stop();
      reject(new Error('the connection closed while sending'));
    };
    socket.on('drain', onDrain);
    socket.on('close', onClose);
  });
}
