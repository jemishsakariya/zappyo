'use client';

import type { JSX, ReactNode } from 'react';

import { FormSection } from '@/components/form';

import {
  EXTERNAL_CHECK_LABELS,
  GAME_TYPE_LABELS,
  INTEGRATION_METHOD_LABELS,
  SUPPORTED_DEVICE_LABELS,
} from '../lib/game-labels';
import { useGameEditor } from './game-editor-shell';

/*
 * The Game configuration and Builds tabs as plain read-only summaries. A new game opens on one of them, so
 * they exist with the editor shell (P2-AD-11); P2-AD-14 and P2-AD-17 replace them with the real tabs.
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

const NOT_SET = <span className="text-mute">Not set</span>;

/** `/games/[gameId]/configuration` until P2-AD-14. */
export function GameConfigurationSummary(): JSX.Element {
  const { game } = useGameEditor();
  const isExternal = game.integrationMethod === 'EXTERNAL_URL';
  return (
    <FormSection
      title="Game configuration"
      description="How the game is added and run. The settings form comes in a later update."
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
        <SummaryRow label="How the game is added">
          {INTEGRATION_METHOD_LABELS[game.integrationMethod]}
        </SummaryRow>
        <SummaryRow label="Engine">
          {game.gameType === null ? NOT_SET : GAME_TYPE_LABELS[game.gameType]}
        </SummaryRow>
        {isExternal ? (
          <>
            <SummaryRow label="Game address">
              {game.externalUrl === null ? (
                NOT_SET
              ) : (
                <span className="break-all">{game.externalUrl}</span>
              )}
            </SummaryRow>
            <SummaryRow label="Address check">
              {game.externalCheckStatus === null ? (
                <span className="text-mute">Not checked yet</span>
              ) : (
                EXTERNAL_CHECK_LABELS[game.externalCheckStatus]
              )}
              {game.externalCheckReason === null ? null : (
                <span className="block text-mute">{game.externalCheckReason}</span>
              )}
            </SummaryRow>
          </>
        ) : null}
        <SummaryRow label="Supported devices">
          {game.supportedDevices.length === 0
            ? NOT_SET
            : game.supportedDevices.map((device) => SUPPORTED_DEVICE_LABELS[device]).join(', ')}
        </SummaryRow>
      </dl>
    </FormSection>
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
