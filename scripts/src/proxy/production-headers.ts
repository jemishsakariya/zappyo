/**
 * Reads the production proxy configuration and finds response headers that would be sent twice.
 *
 * The production `nginx.conf` sets `add_header_inherit merge`: a location keeps the headers its server
 * adds, and adds its own on top. So a header that a server block and one of its locations both add is
 * sent twice, and some headers are then ignored by browsers (two `Cross-Origin-Resource-Policy` values
 * count as none). The files are joined the way nginx joins them: production snippets from
 * `production/snippets`, the shared `conf.d/*.inc` files from `templates/*.inc.template`.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SNIPPET_INCLUDE = /^\/etc\/nginx\/snippets\/([\w.-]+)$/;
const SHARED_INCLUDE = /^\/etc\/nginx\/conf\.d\/([\w-]+)\.inc$/;

/** One header that a block would send more than once. */
export interface RepeatedHeader {
  /** The block, as the chain of block openings from the file's top, e.g. `server assets.… > location /media/`. */
  readonly block: string;
  /** The header name, in lower case. */
  readonly header: string;
}

/**
 * Splits nginx configuration text into words, `{`, `}` and `;`, without comments; quoted words and template
 * variables (`${NAME}`) stay whole.
 */
export function nginxTokens(text: string): string[] {
  const tokens: string[] = [];
  let word = '';
  let quote: string | undefined;
  const endWord = (): void => {
    if (word !== '') {
      tokens.push(word);
      word = '';
    }
  };
  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (quote !== undefined) {
      if (character === quote) {
        quote = undefined;
      } else {
        word += character;
      }
    } else if (character === '$' && text.charAt(index + 1) === '{') {
      // A template variable (`${ZAPPYO_DOMAIN}`), filled in by envsubst before nginx reads the file.
      const end = text.indexOf('}', index);
      word += text.slice(index, end + 1);
      index = end;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '#' && word === '') {
      const lineEnd = text.indexOf('\n', index);
      index = lineEnd === -1 ? text.length : lineEnd;
    } else if (character === '{' || character === '}' || character === ';') {
      endWord();
      tokens.push(character);
    } else if (/\s/.test(character)) {
      endWord();
    } else {
      word += character;
    }
  }
  endWord();
  return tokens;
}

/** The tokens of a production file, with every `include` of a snippet or shared file replaced by its tokens. */
export function expandedTokens(file: string, proxyDirectory: string): string[] {
  const tokens = nginxTokens(readFileSync(file, 'utf8'));
  const expanded: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    const target = tokens[index + 1] ?? '';
    if (token === 'include' && tokens[index + 2] === ';') {
      const included = includedFile(target, proxyDirectory);
      if (included !== undefined) {
        expanded.push(...expandedTokens(included, proxyDirectory));
        index += 2;
        continue;
      }
    }
    expanded.push(token);
  }
  return expanded;
}

/** The file in this repository that an `include` path names, or undefined for one nginx itself ships. */
function includedFile(target: string, proxyDirectory: string): string | undefined {
  const snippet = SNIPPET_INCLUDE.exec(target);
  if (snippet !== null) {
    return path.join(proxyDirectory, 'production', 'snippets', snippet[1] ?? '');
  }
  const shared = SHARED_INCLUDE.exec(target);
  if (shared !== null) {
    return path.join(proxyDirectory, 'templates', `${shared[1] ?? ''}.inc.template`);
  }
  return undefined;
}

interface Block {
  name: string;
  readonly headers: string[];
  readonly children: Block[];
}

/** The blocks of the configuration as a tree, each with the headers its own `add_header` lines name. */
function blockTree(tokens: readonly string[]): Block {
  const top: Block = { name: '', headers: [], children: [] };
  const stack: Block[] = [top];
  let statement: string[] = [];
  for (const token of tokens) {
    const current = stack.at(-1) ?? top;
    if (token === '{') {
      const block: Block = { name: statement.join(' '), headers: [], children: [] };
      current.children.push(block);
      stack.push(block);
    } else if (token === '}') {
      stack.pop();
    } else if (token === ';') {
      const [directive, value] = statement;
      if (directive === 'server_name' && value !== undefined) {
        current.name = `server ${value}`;
      }
      if (directive === 'add_header' && value !== undefined) {
        current.headers.push(value.toLowerCase());
      }
    } else {
      statement.push(token);
      continue;
    }
    statement = [];
  }
  return top;
}

/**
 * Every block that would send a header more than once: its own `add_header` lines plus those of every
 * block around it, wherever they stand in it (merge inheritance). A server block is named by its
 * `server_name`.
 */
export function repeatedHeaders(tokens: readonly string[]): RepeatedHeader[] {
  const repeated: RepeatedHeader[] = [];
  const visit = (block: Block, path: readonly string[], inherited: readonly string[]): void => {
    const all = [...inherited, ...block.headers];
    for (const header of new Set(all)) {
      if (all.filter((name) => name === header).length > 1 && block.headers.includes(header)) {
        repeated.push({ block: path.join(' > '), header });
      }
    }
    for (const child of block.children) {
      visit(child, [...path, child.name], all);
    }
  };
  visit(blockTree(tokens), [], []);
  return repeated;
}
