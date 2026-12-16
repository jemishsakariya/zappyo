'use client';

import { z } from 'zod';
import type { AdminGame, AdminGameAds } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { AppForm, FormSection, SwitchField, useAppForm } from '@/components/form';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';
import { routes } from '@/lib/routes';

import { useFetchLatestGameAds, useGameAds, useSaveGameAds } from '../api/games.queries';
import { SDK_CAPABILITY_LABELS } from '../lib/game-configuration';

import { useGameEditor } from './game-editor-shell';

const GameAdsFormSchema = z.object({ isAdsEnabled: z.boolean() });
type GameAdsValues = z.input<typeof GameAdsFormSchema>;

const LINK_CLASS = 'text-acc underline underline-offset-2';

/** What the game asks for through the SDK, read-only: it is set on the Game configuration tab. */
function Capabilities({
  game,
  capabilities,
}: {
  game: AdminGame;
  capabilities: AdminGameAds['capabilities'];
}): JSX.Element {
  const rows = [
    { label: SDK_CAPABILITY_LABELS.ADS_INTERSTITIAL, asks: capabilities.interstitial },
    { label: SDK_CAPABILITY_LABELS.ADS_REWARDED, asks: capabilities.rewarded },
  ];
  const asksForNone = !capabilities.interstitial && !capabilities.rewarded;
  return (
    <FormSection
      title="Ads inside the game"
      description="A game shows ads inside it only when it asks for them through the Zappyo SDK."
    >
      <dl className="flex flex-col gap-2 text-body-sm" data-testid="ad-capabilities">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap gap-2">
            <dt className="font-semibold">{row.label}:</dt>
            <dd>{row.asks ? 'The game asks for them' : 'The game does not ask for them'}</dd>
          </div>
        ))}
      </dl>
      {asksForNone ? (
        <p className="text-body-sm text-mute">
          So only the ad spaces on the game’s page are affected by the switch above.
        </p>
      ) : null}
      <p className="text-body-sm">
        <Link href={routes.gameTab(game.id, 'configuration')} className={LINK_CLASS}>
          Change what the game asks for on the Game configuration tab
        </Link>
      </p>
    </FormSection>
  );
}

/** A game made for children never gets personalised ads; that is its age classification. */
function ChildDirectedNote({ game }: { game: AdminGame }): JSX.Element | null {
  if (game.ageClassification !== 'CHILD_DIRECTED') {
    return null;
  }
  return (
    <p className="rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
      This game is made for children, so its ads are never personalised.{' '}
      <Link href={routes.gameTab(game.id, 'basic')} className={LINK_CLASS}>
        The age classification is on the Basic tab.
      </Link>
    </p>
  );
}

function GameAdsForm({
  game,
  loaded,
  readOnly,
}: {
  game: AdminGame;
  loaded: AdminGameAds;
  readOnly: boolean;
}): JSX.Element {
  const form = useAppForm(GameAdsFormSchema, { isAdsEnabled: loaded.isAdsEnabled });
  // The version the form started from, then each saved one: the next save sends its `updatedAt`.
  const [current, setCurrent] = useState(loaded);
  const save = useSaveGameAds();
  const fetchLatest = useFetchLatestGameAds();
  return (
    <>
      <ChildDirectedNote game={game} />
      <AppForm
        form={form}
        label="Advertising"
        saveLabel="Save"
        readOnly={readOnly}
        savedMessage={`Advertising saved. ${WEBSITE_UPDATE_NOTE}`}
        fieldLabels={
          { isAdsEnabled: 'Show ads on this game' } satisfies Record<keyof GameAdsValues, string>
        }
        onSave={async (values) => {
          const saved = await save.mutateAsync({
            gameId: game.id,
            body: { isAdsEnabled: values.isAdsEnabled, updatedAt: current.updatedAt },
          });
          setCurrent(saved);
          return { isAdsEnabled: saved.isAdsEnabled };
        }}
        onReloadLatest={async () => {
          const latest = await fetchLatest(game.id);
          setCurrent(latest);
          form.reset({ isAdsEnabled: latest.isAdsEnabled });
        }}
      >
        <FormSection
          title="Ads on this game"
          description="The ad rules and the emergency switch on the Advertising screens apply to every game; this switch is for this game only."
        >
          <SwitchField<GameAdsValues>
            name="isAdsEnabled"
            label="Show ads on this game"
            readOnly={readOnly}
            hint="Off removes the ad spaces from this game’s page and the ads inside the game. Other pages keep theirs."
          />
        </FormSection>
      </AppForm>
      <Capabilities game={game} capabilities={current.capabilities} />
    </>
  );
}

/**
 * `/games/[gameId]/advertising` (P5-AD-07): the game's own ads switch, changed with `games.edit` or
 * `ads.manage` (the shell decides `canEdit` for the tab), and what the game asks for through the SDK.
 */
export function GameAdvertisingTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  const query = useGameAds(game.id);
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the game’s advertising">
        <FormSkeleton fields={2} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject="the game’s advertising"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  return <GameAdsForm game={game} loaded={query.data} readOnly={!canEdit} />;
}
