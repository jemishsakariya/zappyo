/**
 * Ask the ClamAV daemon (clamd) whether it is ready: it answers `PING` with `PONG` once its signature
 * database is loaded. Used by `pnpm run setup`, because clamd needs up to a minute after `docker compose up`.
 * Protocol: https://docs.clamav.net/manual/Usage/Scanning.html#clamd ("z" commands end with a NUL byte).
 */
import { connect } from 'node:net';

export async function pingClamav(host: string, port: number, timeoutMs = 5_000): Promise<void> {
  const answer = await new Promise<string>((resolve, reject) => {
    const socket = connect({ host, port });
    const chunks: Buffer[] = [];
    socket.setTimeout(timeoutMs, () => {
      socket.destroy(new Error(`no answer within ${String(timeoutMs)} ms`));
    });
    socket.on('connect', () => socket.end('zPING\0'));
    socket.on('data', (chunk: Buffer) => chunks.push(chunk));
    socket.on('error', reject);
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
  if (answer.replace(/\0$/, '') !== 'PONG') {
    throw new Error(`ClamAV answered ${JSON.stringify(answer)} instead of PONG`);
  }
}
