'use client';

import { formatDate } from '@zappyo/utilities';
import type { AdminSubmission, AdminSubmissionFile } from '@zappyo/validation';
import { Download } from 'lucide-react';
import { useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { StatusBadge } from '@/components/status-badge';
import { BuildLog } from '@/features/game-builds';
import { useCan } from '@/hooks/use-can';
import { startDownload } from '@/lib/browser-navigation';
import { formatFileSize } from '@/lib/format';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';

import { getSubmissionFileDownload, submissionImageUrl } from '../api/submissions.api';
import { FILE_ROLE_LABELS, imageAltOf, imagesOf, isDownloadable } from '../lib/submission-review';

/*
 * The files of a submission (P6-AD-03): the icon and screenshots as the API's checked WebP copies (never
 * the upload itself, decision 0028 section 9), then every file with its size, checksum and scan result.
 * A clean file can be downloaded by a reviewer through a five-minute link (audit logged); the download is
 * untrusted content, so the panel only hands it to the browser to save.
 */

function deletedText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB' }) ?? iso;
}

/** The icon and screenshots, as the API's checked copies. */
export function SubmittedImages({
  submission,
}: {
  submission: Pick<AdminSubmission, 'id' | 'files'>;
}): JSX.Element {
  const images = imagesOf(submission);
  if (images.length === 0) {
    return <p className="text-body-sm text-mute">No checked images to show.</p>;
  }
  return (
    <ul aria-label="Icon and screenshots" className="flex flex-wrap gap-3">
      {images.map((file) => (
        <li key={file.id} className="flex flex-col gap-1">
          {/* The API's WebP copy on the panel's own origin: next/image would only add a proxy step. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={submissionImageUrl(submission.id, file.id)}
            alt={imageAltOf(file)}
            loading="lazy"
            className={
              file.role === 'ICON'
                ? 'size-24 rounded-md border border-line bg-surf2 object-contain'
                : 'h-32 w-auto max-w-64 rounded-md border border-line bg-surf2 object-contain'
            }
          />
          <span className="text-meta text-mute">{FILE_ROLE_LABELS[file.role]}</span>
        </li>
      ))}
    </ul>
  );
}

/** Download: asks for the short link, then lets the browser save the file. */
function DownloadButton({
  submissionId,
  file,
}: {
  submissionId: string;
  file: AdminSubmissionFile;
}): JSX.Element {
  const [busy, setBusy] = useState(false);
  async function download(): Promise<void> {
    setBusy(true);
    try {
      const link = await getSubmissionFileDownload(submissionId, file.id);
      startDownload(link.url);
    } catch (error) {
      toast.error(error, 'The download could not be started.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      type="button"
      variant="soft"
      size="sm"
      disabled={busy}
      aria-label={`Download ${file.fileName}`}
      onClick={() => void download()}
    >
      <Download aria-hidden="true" className="size-4" />
      Download
    </Button>
  );
}

/** What the scan of one file found: the problem, the checks and the log. */
function ScanDetails({ file }: { file: AdminSubmissionFile }): JSX.Element {
  const result = file.scanResult;
  if (result === null) {
    return <p className="text-body-sm text-mute">The scan has not finished yet.</p>;
  }
  const { checks, detection } = result;
  const findings = checks?.findings ?? [];
  return (
    <div className="flex flex-col gap-2 text-body-sm">
      {result.problem === null ? null : (
        <p className={file.scanStatus === 'CLEAN' ? 'text-warning' : 'text-danger'}>
          {result.problem.message}
        </p>
      )}
      {checks === null ? null : (
        <ul className="flex flex-col gap-1 text-ink">
          <li>
            Malware scan:{' '}
            {checks.malware.status === 'CLEAN'
              ? 'nothing found'
              : `found ${checks.malware.signature ?? 'a threat'}${checks.malware.path === null ? '' : ` in ${checks.malware.path}`}`}
          </li>
          <li>
            Refused files:{' '}
            {checks.forbiddenFiles.length === 0 ? 'none' : checks.forbiddenFiles.join(', ')}
          </li>
          <li>
            Findings:{' '}
            {findings.length === 0
              ? 'none'
              : findings.map((finding) => `${finding.path}: ${finding.message}`).join('; ')}
          </li>
        </ul>
      )}
      {detection === null ? null : (
        <p className="text-ink">
          Engine: {GAME_TYPE_LABELS[detection.gameType]} (
          {String(Math.round(detection.confidence * 100))}% sure)
        </p>
      )}
      {file.role === 'GAME_ZIP' && file.previewEntryPoint !== null ? (
        <p className="text-ink">
          Start file: <span className="font-mono">{file.previewEntryPoint}</span>
        </p>
      ) : null}
      <details className="rounded-md bg-surf2 px-3 py-2">
        <summary className="cursor-pointer font-semibold text-ink">Scan log</summary>
        <div className="pt-2">
          <BuildLog entries={result.log} label={`Scan log of ${file.fileName}`} />
        </div>
      </details>
    </div>
  );
}

/** Every file: role, name, size, scan status, the scan's details, and Download for a clean file. */
export function SubmissionFilesList({
  submission,
}: {
  submission: Pick<AdminSubmission, 'id' | 'files'>;
}): JSX.Element {
  const canReview = useCan('submissions.review');
  if (submission.files.length === 0) {
    return <p className="text-body-sm text-mute">No files were uploaded.</p>;
  }
  return (
    <ul aria-label="Files" className="flex flex-col divide-y divide-line">
      {submission.files.map((file) => (
        <li key={file.id} className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-meta font-semibold text-mute uppercase">
              {FILE_ROLE_LABELS[file.role]}
            </span>
            <span className="min-w-0 flex-1 font-semibold break-all text-ink">{file.fileName}</span>
            <span className="text-meta text-mute">{formatFileSize(file.sizeBytes)}</span>
            <StatusBadge kind="scan" status={file.scanStatus} />
            {file.role === 'GAME_ZIP' ? (
              <StatusBadge kind="preview" status={file.previewStatus} />
            ) : null}
            {canReview && isDownloadable(file) ? (
              <DownloadButton submissionId={submission.id} file={file} />
            ) : null}
          </div>
          {file.filesDeletedAt === null ? null : (
            <p className="text-meta text-mute">
              Its stored copy was deleted on {deletedText(file.filesDeletedAt)}.
            </p>
          )}
          {file.checksumSha256 === null ? null : (
            <p className="text-meta break-all text-mute">
              SHA-256: <span className="font-mono">{file.checksumSha256}</span>
            </p>
          )}
          <ScanDetails file={file} />
        </li>
      ))}
    </ul>
  );
}
