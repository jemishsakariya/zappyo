'use client';

import type { StorageBucket, StorageUsage } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import { HardDrive } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { EmptyState } from '@zappyo/ui';

import { StatCard } from '@/components/charts';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';
import { formatFileSize } from '@/lib/format';
import { routes } from '@/lib/routes';

import { useStorageUsage } from '../api/storage-usage.queries';

type Measured = Extract<StorageUsage, { status: 'MEASURED' }>;

/** Each bucket's name and what it holds. */
const BUCKET_TEXT: Record<StorageBucket, { label: string; definition: string }> = {
  quarantine: {
    label: 'Quarantine',
    definition: 'Uploads waiting for their security scan.',
  },
  games: { label: 'Games', definition: 'The processed files of every game build.' },
  media: { label: 'Media', definition: 'Images and their sizes.' },
};

/** "17 Dec 2026, 03:10", in the admin's own time zone. */
function measuredText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

function count(value: number, one: string, many: string): string {
  return `${value.toLocaleString('en')} ${value === 1 ? one : many}`;
}

/** A section of the page with its heading, so each part is a landmark a screen reader can jump to. */
function Part({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-title-small">
        {title}
      </h2>
      {hint === undefined ? null : <p className="text-body-sm text-mute">{hint}</p>}
      {children}
    </section>
  );
}

function Totals({ usage }: { usage: Measured }): JSX.Element {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Total used"
        value={formatFileSize(usage.totalBytes)}
        definition="Every bucket together."
      />
      {usage.buckets.map((bucket) => (
        <StatCard
          key={bucket.bucket}
          label={BUCKET_TEXT[bucket.bucket].label}
          value={formatFileSize(bucket.bytes)}
          definition={`${BUCKET_TEXT[bucket.bucket].definition} ${count(bucket.objectCount, 'file', 'files')}.`}
        />
      ))}
    </dl>
  );
}

function BiggestGames({ usage }: { usage: Measured }): JSX.Element {
  if (usage.biggestGames.length === 0) {
    return <p className="text-body-sm text-mute">No game has stored builds yet.</p>;
  }
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-body-sm">
        <caption className="sr-only">The games whose builds take the most space</caption>
        <thead className="bg-surf2 text-start text-meta text-mute">
          <tr>
            <th scope="col" className="px-3 py-2 text-start font-medium">
              Game
            </th>
            <th scope="col" className="px-3 py-2 text-end font-medium">
              Builds
            </th>
            <th scope="col" className="px-3 py-2 text-end font-medium">
              Space
            </th>
          </tr>
        </thead>
        <tbody>
          {usage.biggestGames.map((row) => (
            <tr key={row.game.id} className="border-t border-line">
              <th scope="row" className="px-3 py-2 text-start font-normal">
                <Link
                  href={routes.gameTab(row.game.id, 'builds')}
                  className="text-ink hover:underline"
                >
                  {row.game.title}
                </Link>
              </th>
              <td className="px-3 py-2 text-end tabular-nums">
                {row.buildCount.toLocaleString('en')}
              </td>
              <td className="px-3 py-2 text-end tabular-nums">{formatFileSize(row.bytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InactiveBuilds({ usage }: { usage: Measured }): JSX.Element {
  const { builds, count: total, bytes } = usage.inactiveBuilds;
  if (total === 0) {
    return <p className="text-body-sm text-mute">No inactive build is due for cleaning.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body">
        {count(total, 'build', 'builds')} will be cleaned, freeing{' '}
        <strong>{formatFileSize(bytes)}</strong>.
        {builds.length < total ? ` The first ${String(builds.length)} are listed.` : ''}
      </p>
      <div className="relative overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-body-sm">
          <caption className="sr-only">Inactive builds the retention rule will clean</caption>
          <thead className="bg-surf2 text-meta text-mute">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                Build
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                Uploaded
              </th>
              <th scope="col" className="px-3 py-2 text-end font-medium">
                Space
              </th>
            </tr>
          </thead>
          <tbody>
            {builds.map((build) => (
              <tr key={build.id} className="border-t border-line">
                <th scope="row" className="px-3 py-2 text-start font-normal">
                  <Link
                    href={routes.gameBuild(build.game.id, build.id)}
                    className="text-ink hover:underline"
                  >
                    {build.game.title}, version {build.versionNumber}
                  </Link>
                </th>
                <td className="px-3 py-2">
                  <time dateTime={build.createdAt}>{measuredText(build.createdAt)}</time>
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {build.bytes === null ? 'Not recorded' : formatFileSize(build.bytes)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MeasuredUsage({ usage }: { usage: Measured }): JSX.Element {
  return (
    <div className="flex flex-col gap-8">
      <p className="text-body-sm text-mute">
        Measured <time dateTime={usage.measuredAt}>{measuredText(usage.measuredAt)}</time>. The
        numbers are measured once a day.
      </p>
      <Part id="storage-totals" title="Space used">
        <Totals usage={usage} />
      </Part>
      <Part
        id="storage-games"
        title="Biggest games"
        hint="The games whose builds take the most space, biggest first."
      >
        <BiggestGames usage={usage} />
      </Part>
      <Part
        id="storage-inactive"
        title="Inactive builds to clean"
        hint={
          <>
            Old builds that are no longer live. The nightly clean-up deletes them under the rule in{' '}
            <Link href={routes.settingsGroup('games')} className="text-acc underline">
              Games settings
            </Link>
            . A game’s live build is never cleaned.
          </>
        }
      >
        <InactiveBuilds usage={usage} />
      </Part>
      <Part
        id="storage-temporary"
        title="Temporary files"
        hint="Files a worker unpacks while it processes a build. Each worker has its own folder: this is the one that measured."
      >
        <p className="text-body">
          {formatFileSize(usage.temporaryFiles.bytes)} in{' '}
          {count(usage.temporaryFiles.fileCount, 'file', 'files')}.
        </p>
      </Part>
    </div>
  );
}

/**
 * `/system/storage` (P7-AD-10; kyp/adminpanel/screens.md, System): the last daily measurement of the
 * storage, by bucket, the biggest games, the inactive builds the retention rule will clean and the
 * temporary files. Read only: there is no "clean now" (decision 0030, the nightly job cleans).
 */
export function StorageScreen(): JSX.Element {
  const query = useStorageUsage();
  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the storage use">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the storage use"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.data.status === 'NEVER_MEASURED') {
    body = (
      <EmptyState
        icon={<HardDrive />}
        title="Not measured yet"
        description="The storage is measured once a day. The numbers appear here after the first measurement."
      />
    );
  } else {
    body = <MeasuredUsage usage={query.data} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Storage"
        description="How much space the uploads, game builds and images take, and what the nightly clean-up will free."
      />
      {body}
    </div>
  );
}
