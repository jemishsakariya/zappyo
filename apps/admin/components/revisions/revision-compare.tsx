'use client';

import { useMemo, type JSX } from 'react';

import { diffWords, htmlToText, type DiffPart } from './text-diff';

/** One version as the comparison reads it. */
export type ComparedVersion = { title: string; contentHtml: string };

function Part({ part }: { part: DiffPart }): JSX.Element {
  if (part.kind === 'added') {
    return (
      <ins className="bg-success/15 text-ink underline decoration-success">
        <span className="sr-only">Added: </span>
        {part.text}
      </ins>
    );
  }
  if (part.kind === 'removed') {
    return (
      <del className="bg-danger/15 text-ink line-through decoration-danger">
        <span className="sr-only">Removed: </span>
        {part.text}
      </del>
    );
  }
  return <span>{part.text}</span>;
}

/**
 * The changes from one version to another (P4-AD-10): the title, then the text word by word, added text
 * underlined on green and removed text struck through on red, each also named for screen readers.
 */
export function RevisionCompare({
  before,
  after,
  afterLabel,
}: {
  before: ComparedVersion;
  after: ComparedVersion;
  /** What `after` is, in the summary: "the current version". */
  afterLabel: string;
}): JSX.Element {
  const parts = useMemo(
    () => diffWords(htmlToText(before.contentHtml), htmlToText(after.contentHtml)),
    [before.contentHtml, after.contentHtml],
  );
  const changed = parts.some((part) => part.kind !== 'same');
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap gap-4 text-meta text-mute">
        <span>
          <ins className="bg-success/15 text-ink underline decoration-success">Underlined</ins>:
          added since this revision
        </span>
        <span>
          <del className="bg-danger/15 text-ink line-through decoration-danger">Struck through</del>
          : removed since this revision
        </span>
      </p>
      {before.title === after.title ? null : (
        <p className="text-body-sm" data-testid="title-change">
          Title: <Part part={{ kind: 'removed', text: before.title }} /> →{' '}
          <Part part={{ kind: 'added', text: after.title }} />
        </p>
      )}
      {changed ? (
        <div
          className="rounded-md border border-line bg-surf p-4 text-body-sm whitespace-pre-wrap"
          data-testid="text-changes"
        >
          {/* The parts are a fixed list for these two versions: their place is their identity. */}
          {parts.map((part, index) => (
            <Part key={`${String(index)}-${part.kind}`} part={part} />
          ))}
        </div>
      ) : (
        <p className="text-body-sm">The text is the same in this revision and in {afterLabel}.</p>
      )}
    </div>
  );
}
