'use client';

import type { AdminBuild } from '@zappyo/validation';
import { formatDate } from '@zappyo/utilities';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { FormSection } from '@/components/form';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { formatFileSize } from '@/lib/format';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';
import { routes } from '@/lib/routes';

import { useBuild } from '../api/builds.queries';

import { BuildLog } from './build-log';
import { BuildStatusPanel } from './build-status-panel';

/*
 * `/games/[gameId]/builds/[buildId]` (kyp/adminpanel/game-management-flow.md Step 3): the build's status
 * panel, then what it is (files, size, who uploaded it), what detection found, what the safety checks
 * found, and the full processing log.
 */

function dateText(iso: string | null): string {
  return iso === null ? '—' : (formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso);
}

function Row({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <>
      <dt className="text-mute">{label}</dt>
      <dd className="break-words">{children}</dd>
    </>
  );
}

/** A list of paths, or `None`. */
function Paths({ paths }: { paths: readonly string[] }): JSX.Element {
  if (paths.length === 0) {
    return <span className="text-mute">None</span>;
  }
  return (
    <ul className="flex flex-col gap-0.5 font-mono text-meta">
      {paths.map((path) => (
        <li key={path}>{path}</li>
      ))}
    </ul>
  );
}

function Facts({ build }: { build: AdminBuild }): JSX.Element {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
      <Row label="Uploaded by">{build.uploadedBy?.displayName ?? 'Unknown'}</Row>
      <Row label="Uploaded">{dateText(build.createdAt)}</Row>
      <Row label="Processed">{dateText(build.processedAt)}</Row>
      <Row label="Files">
        {build.fileCount === null ? '—' : build.fileCount.toLocaleString('en')}
      </Row>
      <Row label="Size">
        {build.totalSizeBytes === null ? '—' : formatFileSize(build.totalSizeBytes)}
      </Row>
      <Row label="Start file">
        <span className="font-mono">{build.entryPoint ?? 'None'}</span>
      </Row>
      {build.versionNote === '' ? null : <Row label="Note">{build.versionNote}</Row>}
      {build.filesDeletedAt === null ? null : (
        <Row label="Files deleted">{dateText(build.filesDeletedAt)}</Row>
      )}
    </dl>
  );
}

function Detection({ build }: { build: AdminBuild }): JSX.Element {
  const details = build.detectionDetails;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
      <Row label="Detected engine">
        {build.detectedGameType === null
          ? 'Unknown — treated as HTML5'
          : GAME_TYPE_LABELS[build.detectedGameType]}
        {details === null ? '' : ` (${String(Math.round(details.confidence * 100))}% sure)`}
      </Row>
      <Row label="Engine chosen by hand">
        {build.gameTypeOverride === null ? 'None' : GAME_TYPE_LABELS[build.gameTypeOverride]}
      </Row>
      <Row label="What was seen">
        {details === null || details.evidence.length === 0 ? (
          <span className="text-mute">Nothing yet</span>
        ) : (
          <ul className="flex list-disc flex-col gap-0.5 pl-5">
            {details.evidence.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </Row>
      {details === null || details.entryPointCandidates.length === 0 ? null : (
        <Row label="HTML files found">
          <Paths paths={details.entryPointCandidates} />
        </Row>
      )}
    </dl>
  );
}

function Scan({ build }: { build: AdminBuild }): JSX.Element {
  const scan = build.scanResult;
  if (scan === null) {
    return <p className="text-body-sm text-mute">The safety checks have not finished yet.</p>;
  }
  const malware =
    scan.malware.status === 'CLEAN'
      ? 'Clean'
      : `Flagged: ${scan.malware.signature ?? 'unknown signature'}${scan.malware.path === null ? '' : ` in ${scan.malware.path}`}`;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-sm">
      <Row label="Malware scan">
        <span className={scan.malware.status === 'CLEAN' ? 'text-success' : 'text-danger'}>
          {malware}
        </span>
      </Row>
      <Row label="Refused files">
        <Paths paths={scan.forbiddenFiles} />
      </Row>
      <Row label="Findings">
        {scan.findings.length === 0 ? (
          <span className="text-mute">None</span>
        ) : (
          <ul className="flex flex-col gap-1">
            {scan.findings.map((finding) => (
              <li key={`${finding.rule}-${finding.path}`}>
                <span className={finding.severity === 'BLOCK' ? 'text-danger' : 'text-warning'}>
                  {finding.severity === 'BLOCK' ? 'Blocks the build' : 'Advice'}
                </span>
                {' · '}
                <span className="font-mono">{finding.path}</span>: {finding.message}
              </li>
            ))}
          </ul>
        )}
      </Row>
      <Row label="Unknown file types">
        <Paths paths={scan.unknownFileTypes} />
      </Row>
      <Row label="Left out (system files)">
        <Paths paths={scan.skippedFiles} />
      </Row>
    </dl>
  );
}

export type BuildDetailProps = {
  gameId: string;
  buildId: string;
  /** Whether the admin may retry or set the start file. */
  canChange: boolean;
  /** Whether the admin may preview builds (`games.preview`). */
  canPreview: boolean;
};

export function BuildDetail({
  gameId,
  buildId,
  canChange,
  canPreview,
}: BuildDetailProps): JSX.Element {
  const query = useBuild(gameId, buildId);
  const build = query.data;
  const back = (
    <Link
      href={routes.gameTab(gameId, 'builds')}
      className="text-body-sm text-acc underline underline-offset-2"
    >
      All builds
    </Link>
  );
  if (query.isError) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <LoadErrorState
          subject="this build"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {back}
      <BuildStatusPanel
        gameId={gameId}
        buildId={buildId}
        canChange={canChange}
        canPreview={canPreview}
        detailsHref={null}
        headingLevel={2}
      />
      {build === undefined ? null : (
        <>
          <FormSection title="About this build">
            <Facts build={build} />
          </FormSection>
          <FormSection
            title="Detection"
            description="Advice, not a verdict: the engine can be chosen by hand on the Game configuration tab."
          >
            <Detection build={build} />
          </FormSection>
          <FormSection title="Safety checks">
            <Scan build={build} />
          </FormSection>
          <section id="build-log" aria-labelledby="build-log-title" className="flex flex-col gap-3">
            <h2 id="build-log-title" className="text-body font-semibold text-ink">
              Log
            </h2>
            <BuildLog entries={build.processingLog} />
          </section>
        </>
      )}
    </div>
  );
}
