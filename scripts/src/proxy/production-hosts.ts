/**
 * Which server block of the production proxy answers a host name on the TLS port (decision 0039).
 *
 * The production template is filled in the way the proxy image fills it in (envsubst), and the server
 * blocks on port 8443 are then searched in nginx's order: an exact `server_name` first, then the regular
 * expressions in the order they appear in the file. A name that matches none lands in the default server,
 * which refuses the TLS handshake. Wildcard names (`*.example.org`) are not used by the template.
 */
import { nginxTokens } from './production-headers.js';

/** One server block: its names and the ports it listens on. */
export interface ServerBlock {
  readonly names: readonly string[];
  readonly listens: readonly string[];
}

/** Replaces each `${NAME}` the way envsubst does; a name without a value is an error, not an empty string. */
export function fillTemplate(text: string, values: Readonly<Record<string, string>>): string {
  return text.replaceAll(/\$\{([A-Z0-9_]+)\}/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) {
      throw new Error(`The template uses \${${name}}, which has no value.`);
    }
    return value;
  });
}

/** The top-level server blocks of filled-in configuration text. */
export function serverBlocks(text: string): ServerBlock[] {
  const tokens = nginxTokens(text);
  const blocks: ServerBlock[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index] === 'server' && tokens[index + 1] === '{') {
      const names: string[] = [];
      const listens: string[] = [];
      let depth = 0;
      let position = index + 1;
      do {
        const token = tokens[position] ?? '';
        if (token === '{') {
          depth += 1;
        } else if (token === '}') {
          depth -= 1;
        } else if (depth === 1 && (token === 'server_name' || token === 'listen')) {
          const end = tokens.indexOf(';', position);
          (token === 'listen' ? listens : names).push(tokens.slice(position + 1, end).join(' '));
          position = end;
        }
        position += 1;
      } while (depth > 0 && position < tokens.length);
      blocks.push({ names: names.flatMap((line) => line.split(' ')), listens });
      index = position - 1;
    }
  }
  return blocks;
}

/**
 * The first name of the 8443 server block that answers `host`, or undefined when only the default server
 * (which refuses the handshake) would.
 */
export function blockForHost(blocks: readonly ServerBlock[], host: string): string | undefined {
  const tls = blocks.filter((block) =>
    block.listens.some((listen) => listen.startsWith('8443') && !listen.includes('default_server')),
  );
  const exact = tls.find((block) =>
    block.names.some((name) => !name.startsWith('~') && name === host),
  );
  if (exact !== undefined) {
    return exact.names[0];
  }
  const pattern = tls.find((block) =>
    block.names.some((name) => name.startsWith('~') && new RegExp(name.slice(1)).test(host)),
  );
  return pattern?.names[0];
}
