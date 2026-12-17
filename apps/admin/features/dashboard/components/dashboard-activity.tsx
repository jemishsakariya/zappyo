'use client';

import type { AdminDashboard, DashboardActivity, DashboardAds } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import Link from 'next/link';
import { useId, type JSX } from 'react';

import { Select } from '@zappyo/ui';

import { countText, moneyText, WAITING_FOR_PROVIDER_TEXT } from '@/features/ads';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { barPercent, launchesText, partView, showsAnyPart } from '../lib/dashboard-parts';
import {
  DASHBOARD_RANGE_PRESETS,
  presetLabel,
  type DashboardRangePreset,
} from '../lib/dashboard-range';
import { CardLink, DashboardCard, LINK_CLASS, PartUnavailable } from './dashboard-card';

const SECTION_TITLE_ID = 'dashboard-activity-title';

/** "11 Dec 2026": a calendar day of the summaries, which count UTC days. */
function dayText(date: string): string {
  return formatDate(date, { locale: 'en-GB', timeZone: 'UTC' }) ?? date;
}

/** "11 Dec": a day in the per-day table. */
function shortDayText(date: string): string {
  const day = new Date(date);
  if (Number.isNaN(day.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(day);
}

type ActivitySectionProps = {
  dashboard: AdminDashboard;
  preset: DashboardRangePreset;
  onPresetChange: (preset: DashboardRangePreset) => void;
  /** Another range is loading; the numbers shown are the last range's. */
  isUpdating: boolean;
  onRetry: () => void;
};

/**
 * The range-bound part of the dashboard (P7-AD-02): game activity and popular games (`analytics.view`) and
 * ad performance (`ads.view`) for the chosen days. Hidden when the admin may see neither.
 */
export function ActivitySection({
  dashboard,
  preset,
  onPresetChange,
  isUpdating,
  onRetry,
}: ActivitySectionProps): JSX.Element | null {
  if (!showsAnyPart(dashboard, ['activity', 'ads'])) {
    return null;
  }
  const activity = partView(dashboard, 'activity');
  const ads = partView(dashboard, 'ads');
  return (
    <section aria-labelledby={SECTION_TITLE_ID} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id={SECTION_TITLE_ID} className="text-title-small">
            Activity
          </h2>
          {isUpdating ? (
            <p role="status" className="text-body-sm text-mute">
              Updating the numbers…
            </p>
          ) : null}
        </div>
        <RangeSelect preset={preset} onChange={onPresetChange} />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {activity.state === 'unavailable' ? (
          <DashboardCard
            id="dashboard-game-activity-title"
            title="Game activity"
            description="Launches and estimated visitors, from our own counts."
          >
            <PartUnavailable subject="the game activity" onRetry={onRetry} />
          </DashboardCard>
        ) : null}
        {activity.state === 'ready' ? (
          <>
            <GameActivityCard activity={activity.value} />
            <PopularGamesCard activity={activity.value} />
          </>
        ) : null}
        {ads.state === 'unavailable' ? (
          <DashboardCard
            id="dashboard-ads-title"
            title="Ad performance"
            description="As the ad providers report it."
          >
            <PartUnavailable subject="the ad performance" onRetry={onRetry} />
          </DashboardCard>
        ) : null}
        {ads.state === 'ready' ? <AdsCard ads={ads.value} /> : null}
      </div>
    </section>
  );
}

function RangeSelect({
  preset,
  onChange,
}: {
  preset: DashboardRangePreset;
  onChange: (preset: DashboardRangePreset) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-body-sm font-semibold text-ink">
        Days shown
      </label>
      <Select
        id={id}
        value={String(preset)}
        className="w-44"
        onChange={(event) => {
          const chosen = DASHBOARD_RANGE_PRESETS.find(
            (days) => String(days) === event.target.value,
          );
          if (chosen !== undefined) {
            onChange(chosen);
          }
        }}
      >
        {DASHBOARD_RANGE_PRESETS.map((days) => (
          <option key={days} value={String(days)}>
            {presetLabel(days)}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** One big number with its name. */
function Stat({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex flex-col gap-1 rounded-md bg-surf2 p-3">
      <dt className="text-body-sm text-mute">{label}</dt>
      <dd className="text-title-section text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * Launches, successful loads and visitors, then one row per day. The bars are plain HTML; the shared chart
 * card (P7-AD-01) can replace them later.
 */
function GameActivityCard({ activity }: { activity: DashboardActivity }): JSX.Element {
  const largest = Math.max(0, ...activity.days.map((day) => day.launchAttempts));
  const isEmpty = activity.launchAttempts === 0 && activity.estimatedVisitors === 0;
  return (
    <DashboardCard
      id="dashboard-game-activity-title"
      title="Game activity"
      description={`From ${dayText(activity.range.from)} to ${dayText(activity.range.to)}, from our own counts.`}
      footer={<CardLink href={routes.analytics()}>Open analytics</CardLink>}
    >
      <dl className="grid grid-cols-3 gap-2">
        <Stat label="Launches" value={countText(activity.launchAttempts)} />
        <Stat label="Loaded" value={countText(activity.successfulLoads)} />
        <Stat label="Visitors (est.)" value={countText(activity.estimatedVisitors)} />
      </dl>
      {isEmpty ? (
        <p className="text-body-sm text-mute">No game activity in these days yet.</p>
      ) : (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-body-sm">
            <caption className="sr-only">Launches and estimated visitors per day</caption>
            <thead>
              <tr className="text-meta text-mute">
                <th scope="col" className="py-1 text-start font-semibold">
                  Day
                </th>
                <th scope="col" className="py-1 text-start font-semibold">
                  Launches
                </th>
                <th scope="col" className="py-1 text-end font-semibold">
                  Visitors
                </th>
              </tr>
            </thead>
            <tbody>
              {activity.days.map((day) => (
                <tr key={day.date} className="border-t border-line">
                  <th scope="row" className="py-1 pr-2 text-start font-normal whitespace-nowrap">
                    {shortDayText(day.date)}
                  </th>
                  <td className="w-full py-1">
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className="h-2 flex-1 rounded-pill bg-surf2">
                        <span
                          className="block h-2 rounded-pill bg-acc"
                          style={{ width: `${String(barPercent(day.launchAttempts, largest))}%` }}
                        />
                      </span>
                      <span className="w-12 text-end tabular-nums">
                        {countText(day.launchAttempts)}
                      </span>
                    </span>
                  </td>
                  <td className="py-1 pl-2 text-end tabular-nums">
                    {countText(day.estimatedVisitors)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardCard>
  );
}

/** The games with the most launches in the range; each opens its page for an admin who may see games. */
function PopularGamesCard({ activity }: { activity: DashboardActivity }): JSX.Element {
  const mayOpenGames = useCan('games.view');
  return (
    <DashboardCard
      id="dashboard-popular-games-title"
      title="Popular games"
      description="The most launched games in these days."
      footer={<CardLink href={routes.analytics()}>Open the analytics overview</CardLink>}
    >
      {activity.popularGames.length === 0 ? (
        <p className="text-body-sm text-mute">No game was launched in these days.</p>
      ) : (
        <ol className="flex flex-col">
          {activity.popularGames.map((popular) => {
            const label = (
              <>
                <span className="truncate text-body text-ink">{popular.game.title}</span>
                <span className="shrink-0 text-body-sm text-mute tabular-nums">
                  {launchesText(popular.launchAttempts)}
                </span>
              </>
            );
            return (
              <li key={popular.game.id}>
                {mayOpenGames ? (
                  <Link
                    href={routes.game(popular.game.id)}
                    className={`flex items-center justify-between gap-3 px-2 py-1.5 hover:bg-surf2 ${LINK_CLASS}`}
                  >
                    {label}
                  </Link>
                ) : (
                  <span className="flex items-center justify-between gap-3 px-2 py-1.5">
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </DashboardCard>
  );
}

/**
 * The provider numbers for the range, never a made-up one: while no provider reports, the reports' own
 * waiting words instead of numbers.
 */
function AdsCard({ ads }: { ads: DashboardAds }): JSX.Element {
  return (
    <DashboardCard
      id="dashboard-ads-title"
      title="Ad performance"
      description="As the ad providers report it."
      footer={<CardLink href={routes.adReports()}>Open ad reports</CardLink>}
    >
      {ads.status === 'WAITING_FOR_PROVIDER_APPROVAL' ? (
        <p className="rounded-md bg-surf2 p-3 text-body-sm text-ink">
          <span className="font-semibold">Waiting for provider approval.</span>{' '}
          {WAITING_FOR_PROVIDER_TEXT}
        </p>
      ) : (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          <Stat label="Impressions" value={countText(ads.totals.impressions)} />
          <Stat label="Clicks" value={countText(ads.totals.clicks)} />
          <Stat
            label="Estimated earnings"
            value={moneyText(ads.totals.estimatedEarningsMicros, ads.currency)}
          />
        </dl>
      )}
    </DashboardCard>
  );
}
