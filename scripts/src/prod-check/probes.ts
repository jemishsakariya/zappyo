/**
 * Small Node programs the production-stack check runs inside containers (`node --input-type=module -e`),
 * to look at the stack from where an attacker could stand.
 */

/** `<host> <port>`: prints `open`, or `closed:<reason>` when no connection opens within 3 seconds. */
export const TCP_PROBE_SCRIPT = `
import { connect } from 'node:net';
const [host, port] = process.argv.slice(1);
const socket = connect({ host, port: Number(port) });
socket.setTimeout(3000, () => { process.stdout.write('closed:timeout'); socket.destroy(); });
socket.on('connect', () => { process.stdout.write('open'); socket.destroy(); });
socket.on('error', (error) => process.stdout.write('closed:' + (error.code ?? 'error')));
`;

/** `<url>`: prints the HTTP status of a GET, from inside a container. */
export const STATUS_PROBE_SCRIPT = `
const [url] = process.argv.slice(1);
const response = await fetch(url, { redirect: 'manual' });
process.stdout.write(String(response.status));
`;

export interface TcpProbe {
  from: string;
  target: string;
  answer: string;
}

/** Every probe that reached a data store; empty when none did. */
export function reachedDataStores(probes: readonly TcpProbe[]): string[] {
  return probes
    .filter((probe) => !probe.answer.startsWith('closed:'))
    .map((probe) => `${probe.from} reached ${probe.target} (${probe.answer || 'no answer'})`);
}
