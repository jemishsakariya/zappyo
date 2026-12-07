import type { JSX } from 'react';

/** The editor's place while TipTap loads. */
export function RichTextEditorSkeleton(): JSX.Element {
  return (
    <div aria-hidden="true" className="h-52 animate-pulse rounded-xl border border-line bg-surf2" />
  );
}
