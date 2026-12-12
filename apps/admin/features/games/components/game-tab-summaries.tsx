'use client';

import type { JSX, ReactNode } from 'react';

import { FormSection } from '@/components/form';

import { useGameEditor } from './game-editor-shell';

/*
 * The Builds tab as a plain read-only summary. A new game opens on it, so it exists with the editor shell
 * (P2-AD-11); P2-AD-17 replaces it with the real tab. (The Game configuration summary gave way to the real
 * tab in P2-AD-14.)
 */

/** One label and value of a summary. */
function SummaryRow({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <>
      <dt className="text-mute">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

/** `/games/[gameId]/builds` until P2-AD-17. */
export function GameBuildsSummary(): JSX.Element {
  const { game } = useGameEditor();
  return (
    <FormSection
      title="Builds"
      description="The uploaded versions of the game. Uploading and choosing builds comes in a later update."
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
        <SummaryRow label="Active build">
          {game.activeBuild === null ? (
            <span className="text-mute">None yet</span>
          ) : (
            `Version ${game.activeBuild.versionNumber}`
          )}
        </SummaryRow>
      </dl>
    </FormSection>
  );
}
