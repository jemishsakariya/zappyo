/**
 * The kyp link check (decision 0031 section 3, P8-BE-14, P8-FE-10): every relative link in a kyp Markdown
 * file must lead to a file or folder of the repository, and a `#section` part to a heading of the Markdown
 * file it names. Web addresses (`http:`, `https:`, `mailto:`) are not fetched. Links written inside code
 * (fenced blocks and backticks) are not links, so they are not checked.
 */
import path from 'node:path';

/** One Markdown file, its path relative to the repository root, with `/` between folders. */
export type MarkdownFile = { path: string; text: string };

/** What the check needs to know about the repository besides the Markdown files. */
export type Repository = {
  /** Whether a path relative to the repository root (with `/`) is a file or a folder. */
  exists: (repositoryPath: string) => boolean;
};

export type BrokenLink = { file: string; line: number; target: string; reason: string };

/** `[text](target)` or `[text](target "title")`; an image `![…](…)` is matched the same way. */
const INLINE_LINK = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
/** A reference definition: `[name]: target`. */
const REFERENCE_DEFINITION = /^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+"[^"]*")?\s*$/;
const WEB_ADDRESS = /^[a-z][a-z0-9+.-]*:/i;
const FENCE = /^\s{0,3}(```|~~~)/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

/** The line with inline code (`…`) blanked out, so a link written as code is not read as one. */
function withoutInlineCode(line: string): string {
  return line.replace(/(`+)[^`]*?\1/g, (code) => ' '.repeat(code.length));
}

/** The lines outside fenced code blocks, with their 1-based numbers. */
function proseLines(text: string): { line: number; text: string }[] {
  const lines: { line: number; text: string }[] = [];
  let fence: string | null = null;
  text.split('\n').forEach((raw, index) => {
    const opening = FENCE.exec(raw);
    if (opening !== null) {
      const marker = opening[1] ?? '';
      if (fence === null) {
        fence = marker;
      } else if (fence === marker) {
        fence = null;
      }
      return;
    }
    if (fence === null) {
      lines.push({ line: index + 1, text: withoutInlineCode(raw) });
    }
  });
  return lines;
}

/**
 * GitHub's anchor for a heading: lower case, inline-code marks, links and emphasis reduced to their text,
 * every character that is not a letter, a digit, a space, `-` or `_` removed, spaces made `-`.
 */
export function headingAnchor(heading: string): string {
  return heading
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-');
}

/** Every anchor a Markdown file has; a repeated heading gets `-1`, `-2`, … as on GitHub. */
export function anchorsOf(text: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  for (const { text: line } of proseLines(text)) {
    const heading = HEADING.exec(line);
    if (heading === null) {
      continue;
    }
    const anchor = headingAnchor(heading[1] ?? '');
    const count = seen.get(anchor) ?? 0;
    seen.set(anchor, count + 1);
    anchors.add(count === 0 ? anchor : `${anchor}-${String(count)}`);
  }
  return anchors;
}

/** Every link target in the file outside code, with its line. */
export function linksOf(text: string): { line: number; target: string }[] {
  const links: { line: number; target: string }[] = [];
  for (const { line, text: prose } of proseLines(text)) {
    const definition = REFERENCE_DEFINITION.exec(prose);
    if (definition !== null) {
      links.push({ line, target: definition[1] ?? '' });
      continue;
    }
    for (const match of prose.matchAll(INLINE_LINK)) {
      links.push({ line, target: match[1] ?? '' });
    }
  }
  return links;
}

function decoded(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

/** The broken links of every file, in file and line order. */
export function findBrokenLinks(
  files: readonly MarkdownFile[],
  repository: Repository,
): BrokenLink[] {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const anchorCache = new Map<string, Set<string>>();
  const anchorsAt = (filePath: string): Set<string> | undefined => {
    const file = byPath.get(filePath);
    if (file === undefined) {
      return undefined;
    }
    const cached = anchorCache.get(filePath) ?? anchorsOf(file.text);
    anchorCache.set(filePath, cached);
    return cached;
  };

  const broken: BrokenLink[] = [];
  for (const file of files) {
    for (const { line, target } of linksOf(file.text)) {
      if (WEB_ADDRESS.test(target)) {
        continue;
      }
      const hashAt = target.indexOf('#');
      const pathPart = decoded(hashAt === -1 ? target : target.slice(0, hashAt));
      const anchor = hashAt === -1 ? null : decoded(target.slice(hashAt + 1));
      const report = (reason: string): void => {
        broken.push({ file: file.path, line, target, reason });
      };

      const resolved =
        pathPart === ''
          ? file.path
          : path.posix.normalize(path.posix.join(path.posix.dirname(file.path), pathPart));
      if (resolved.startsWith('../') || path.posix.isAbsolute(resolved)) {
        report('leads outside the repository');
        continue;
      }
      const resolvedFile = resolved.replace(/\/$/, '');
      if (pathPart !== '' && !repository.exists(resolvedFile)) {
        report('no such file or folder');
        continue;
      }
      if (anchor === null || anchor === '' || !resolvedFile.endsWith('.md')) {
        continue;
      }
      const anchors = anchorsAt(resolvedFile);
      if (anchors !== undefined && !anchors.has(anchor)) {
        report(`no heading for #${anchor} in ${resolvedFile}`);
      }
    }
  }
  return broken;
}
