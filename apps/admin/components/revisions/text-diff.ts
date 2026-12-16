/*
 * The word-by-word comparison of the revision history (P4-AD-10): the text of two versions of a page or
 * post, with what was added and what was removed. Myers' diff on words and spaces, after the shared start
 * and end are set aside.
 */

export type DiffPart = { kind: 'same' | 'added' | 'removed'; text: string };

/** Beyond this many differing words the comparison shows the whole text as replaced. */
export const DIFF_WORD_LIMIT = 40_000;

const BLOCK_END = /<\/(p|h[1-6]|li|tr|blockquote|pre|div|table|ul|ol)>/gi;
const LINE_BREAK = /<br\s*\/?>/gi;

/**
 * The readable text of stored rich text, one line per paragraph, heading, list item or table row. Parsed
 * by `DOMParser`, whose documents never run scripts or load images.
 */
export function htmlToText(html: string): string {
  const marked = html.replace(BLOCK_END, '$&\n').replace(LINE_BREAK, '\n');
  const text = new DOMParser().parseFromString(marked, 'text/html').body.textContent;
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n');
}

function tokens(text: string): string[] {
  return text.match(/\s+|[^\s]+/g) ?? [];
}

type Op = { kind: DiffPart['kind']; token: string };

/** Myers' shortest edit script between `a` and `b`, as one operation per token. */
function editScript(a: readonly string[], b: readonly string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  // The furthest points of each step, kept for the walk back: trace[d] holds k from -d-1 to d+1.
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0));
      let x = down ? (v[offset + k + 1] ?? 0) : (v[offset + k - 1] ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        return walkBack(trace, a, b, d);
      }
    }
  }
  return [];
}

function walkBack(
  trace: Int32Array[],
  a: readonly string[],
  b: readonly string[],
  last: number,
): Op[] {
  const ops: Op[] = [];
  let x = a.length;
  let y = b.length;
  for (let d = last; d > 0; d -= 1) {
    const step = trace[d] ?? new Int32Array();
    const at = (k: number): number => step[k + d + 1] ?? 0;
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const previousK = down ? k + 1 : k - 1;
    const previousX = at(previousK);
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      ops.push({ kind: 'same', token: a[x - 1] ?? '' });
      x -= 1;
      y -= 1;
    }
    if (down) {
      ops.push({ kind: 'added', token: b[y - 1] ?? '' });
      y -= 1;
    } else {
      ops.push({ kind: 'removed', token: a[x - 1] ?? '' });
      x -= 1;
    }
  }
  while (x > 0 && y > 0) {
    ops.push({ kind: 'same', token: a[x - 1] ?? '' });
    x -= 1;
    y -= 1;
  }
  return ops.reverse();
}

/** Joins neighbouring operations of the same kind into parts. */
function joined(ops: readonly Op[]): DiffPart[] {
  const parts: DiffPart[] = [];
  for (const op of ops) {
    const lastPart = parts.at(-1);
    if (lastPart !== undefined && lastPart.kind === op.kind) {
      lastPart.text += op.token;
    } else {
      parts.push({ kind: op.kind, text: op.token });
    }
  }
  return parts;
}

/** What changed from `before` to `after`, word by word. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = tokens(before);
  const b = tokens(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const middleA = a.slice(start, endA);
  const middleB = b.slice(start, endB);
  const middle: Op[] =
    middleA.length + middleB.length > DIFF_WORD_LIMIT
      ? [
          ...middleA.map((token): Op => ({ kind: 'removed', token })),
          ...middleB.map((token): Op => ({ kind: 'added', token })),
        ]
      : editScript(middleA, middleB);
  return joined([
    ...a.slice(0, start).map((token): Op => ({ kind: 'same', token })),
    ...middle,
    ...a.slice(endA).map((token): Op => ({ kind: 'same', token })),
  ]);
}
