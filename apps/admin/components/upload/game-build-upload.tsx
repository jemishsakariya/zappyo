'use client';

import { FileArchive } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type JSX,
} from 'react';

import { Button, cn } from '@zappyo/ui';

import { useUnsavedGuard } from '@/hooks/use-unsaved-guard';
import { formatFileSize } from '@/lib/format';
import {
  bytesPerSecond,
  recentSamples,
  speedText,
  timeLeftText,
  type TransferSample,
} from '@/lib/transfer-rate';
import { isApiError } from '@/services/api-error';
import {
  ConnectionLostError,
  UploadFailedError,
  UploadPausedError,
  type UploadProgress,
} from '@/services/upload-client';

import { folderOf, folderRefusal, rulesText, zipRefusal } from './build-upload-rules';
import {
  deleteUploadSession,
  resumeBuild,
  sendBuild,
  type ChosenBuild,
} from './game-build-upload.api';
import { UPLOAD_IN_PROGRESS_MESSAGE } from './image-upload';
import { useUploadLimits } from './image-upload.queries';

/*
 * The game build upload (kyp/adminpanel/game-management-flow.md section 3): the limits first, then a ZIP
 * file or the game's whole folder, refused before anything is sent when it breaks a limit. The files go
 * straight to storage (AD-0005, AD-0009) with the progress, speed and time left. Pause keeps what arrived;
 * Resume carries on from there. A dropped connection waits, then carries on by itself when the browser is
 * back online. Cancel deletes the upload. Leaving the page asks first.
 */

/** How often a dropped upload tries to carry on while the browser has not said it is back online. */
export const RECONNECT_EVERY_MS = 10_000;

const GENERIC_FAILURE = 'The build could not be uploaded. Please try again.';

type Transfer = {
  /** The ZIP's or the folder's name. */
  name: string;
  uploadSessionId: string | null;
  sentBytes: number;
  totalBytes: number;
  /** Bytes a second over the last few seconds; `null` until measured. */
  rate: number | null;
};

/** Where the upload is. */
type Stage =
  | { name: 'idle'; refusal: string | null; notice: string | null }
  | { name: 'sending'; transfer: Transfer }
  | { name: 'paused'; transfer: Transfer }
  | { name: 'reconnecting'; transfer: Transfer }
  | { name: 'failed'; transfer: Transfer; message: string }
  | { name: 'done'; fileName: string };

function failureMessage(error: unknown): string {
  if (error instanceof UploadFailedError) {
    return error.message;
  }
  return isApiError(error) ? error.message : GENERIC_FAILURE;
}

function nameOf(chosen: ChosenBuild): string {
  return chosen.kind === 'ZIP' ? chosen.file.name : chosen.folderName;
}

function totalOf(chosen: ChosenBuild): number {
  return chosen.kind === 'ZIP'
    ? chosen.file.size
    : chosen.files.reduce((sum, { file }) => sum + file.size, 0);
}

export type GameBuildUploadProps = {
  gameId: string;
  /** Called with the new build once the upload is complete; the worker checks it next. */
  onUploaded: (buildId: string | null) => void;
};

export function GameBuildUpload({ gameId, onUploaded }: GameBuildUploadProps): JSX.Element {
  const id = useId();
  const rulesId = `${id}-rules`;
  const zipInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const running = useRef<AbortController | null>(null);
  const chosen = useRef<ChosenBuild | null>(null);
  const openSession = useRef<string | null>(null);
  const samples = useRef<TransferSample[]>([]);
  const [stage, setStage] = useState<Stage>({ name: 'idle', refusal: null, notice: null });
  const [dragging, setDragging] = useState(false);
  const limits = useUploadLimits();
  const busy = stage.name === 'sending' || stage.name === 'paused' || stage.name === 'reconnecting';
  useUnsavedGuard(busy, UPLOAD_IN_PROGRESS_MESSAGE);

  // Leaving the screen stops the upload and deletes its session: nothing will resume it.
  useEffect(
    () => () => {
      if (running.current !== null) {
        running.current.abort();
      } else if (openSession.current !== null) {
        void deleteUploadSession(openSession.current).catch(() => undefined);
      }
    },
    [],
  );

  function progress({ sentBytes, totalBytes }: UploadProgress): void {
    samples.current = recentSamples([...samples.current, { at: performance.now(), sentBytes }]);
    const rate = bytesPerSecond(samples.current);
    setStage((now) =>
      now.name === 'sending'
        ? { ...now, transfer: { ...now.transfer, sentBytes, totalBytes, rate } }
        : now,
    );
  }

  /** Runs one go of the upload (the first, or a resume) and moves to the stage its end calls for. */
  async function run(
    transfer: Transfer,
    go: (signal: AbortSignal) => Promise<{ buildId: string | null }>,
  ): Promise<void> {
    const controller = new AbortController();
    running.current = controller;
    samples.current = [];
    setStage({ name: 'sending', transfer: { ...transfer, rate: null } });
    const latest = (): Transfer => ({ ...transfer, uploadSessionId: openSession.current });
    try {
      const completed = await go(controller.signal);
      openSession.current = null;
      setStage({ name: 'done', fileName: transfer.name });
      onUploaded(completed.buildId);
    } catch (error) {
      if (controller.signal.reason instanceof UploadPausedError) {
        setStage((now) => ({
          name: 'paused',
          transfer: now.name === 'sending' ? now.transfer : latest(),
        }));
      } else if (error instanceof ConnectionLostError) {
        setStage((now) => ({
          name: 'reconnecting',
          transfer: {
            ...(now.name === 'sending' ? now.transfer : latest()),
            uploadSessionId: error.uploadSessionId,
            rate: null,
          },
        }));
      } else if (controller.signal.aborted) {
        // Cancelled: the client deleted the session.
        openSession.current = null;
        setStage({ name: 'idle', refusal: null, notice: 'Upload cancelled.' });
      } else {
        openSession.current = null;
        setStage((now) => ({
          name: 'failed',
          transfer: now.name === 'sending' ? now.transfer : latest(),
          message: failureMessage(error),
        }));
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
      }
    }
  }

  function start(build: ChosenBuild): void {
    chosen.current = build;
    openSession.current = null;
    const transfer: Transfer = {
      name: nameOf(build),
      uploadSessionId: null,
      sentBytes: 0,
      totalBytes: totalOf(build),
      rate: null,
    };
    void run(transfer, (signal) =>
      sendBuild({
        gameId,
        chosen: build,
        signal,
        onProgress: progress,
        onSessionOpened: (uploadSessionId) => {
          openSession.current = uploadSessionId;
        },
      }),
    );
  }

  function resume(transfer: Transfer): void {
    const build = chosen.current;
    const uploadSessionId = openSession.current;
    if (build === null || uploadSessionId === null || running.current !== null) {
      return;
    }
    void run(transfer, (signal) =>
      resumeBuild({ uploadSessionId, chosen: build, signal, onProgress: progress }),
    );
  }

  function cancel(): void {
    if (running.current !== null) {
      running.current.abort();
      return;
    }
    const uploadSessionId = openSession.current;
    openSession.current = null;
    if (uploadSessionId !== null) {
      void deleteUploadSession(uploadSessionId).catch(() => undefined);
    }
    setStage({ name: 'idle', refusal: null, notice: 'Upload cancelled.' });
  }

  // After a dropped connection: carry on as soon as the browser is back online, and try now and then in
  // case it never says so.
  const reconnecting = stage.name === 'reconnecting' ? stage.transfer : null;
  useEffect(() => {
    if (reconnecting === null) {
      return;
    }
    const tryAgain = (): void => {
      resume(reconnecting);
    };
    window.addEventListener('online', tryAgain);
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        tryAgain();
      }
    }, RECONNECT_EVERY_MS);
    return () => {
      window.removeEventListener('online', tryAgain);
      window.clearInterval(timer);
    };
    // `resume` reads refs only; the effect follows the stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reconnecting]);

  function refuse(refusal: string): void {
    setStage({ name: 'idle', refusal, notice: null });
  }

  function pickZip(files: FileList | null): void {
    const loaded = limits.data;
    const file = files?.[0];
    if (loaded === undefined || files === null || file === undefined) {
      return;
    }
    if (files.length > 1) {
      refuse('Choose one ZIP file, or the game’s folder.');
      return;
    }
    const refusal = zipRefusal(file, loaded);
    if (refusal !== null) {
      refuse(refusal);
      return;
    }
    start({ kind: 'ZIP', file });
  }

  function pickFolder(files: FileList | null): void {
    const loaded = limits.data;
    if (loaded === undefined || files === null || files.length === 0) {
      return;
    }
    const folder = folderOf(
      Array.from(files, (file) => ({ file, relativePath: file.webkitRelativePath || file.name })),
    );
    const refusal = folderRefusal(folder.files, loaded);
    if (refusal !== null) {
      refuse(refusal);
      return;
    }
    start({ kind: 'FOLDER', folderName: folder.folderName, files: folder.files });
  }

  function onZipChosen(event: ChangeEvent<HTMLInputElement>): void {
    pickZip(event.target.files);
    // Lets the same file be chosen again after a refusal.
    event.target.value = '';
  }

  function onFolderChosen(event: ChangeEvent<HTMLInputElement>): void {
    pickFolder(event.target.files);
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setDragging(false);
    if (!busy) {
      pickZip(event.dataTransfer.files);
    }
  }

  const choiceButtons = (
    <div className="flex flex-wrap justify-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="soft"
        disabled={limits.data === undefined}
        aria-describedby={rulesId}
        onClick={() => zipInput.current?.click()}
      >
        Choose ZIP file
      </Button>
      <Button
        type="button"
        size="sm"
        variant="soft"
        disabled={limits.data === undefined}
        aria-describedby={rulesId}
        onClick={() => folderInput.current?.click()}
      >
        Choose folder
      </Button>
    </div>
  );

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-3">
      <span id={`${id}-label`} className="text-body-sm font-semibold text-ink">
        Upload a build
      </span>
      <Rules id={rulesId} limits={limits} />
      <input
        ref={zipInput}
        type="file"
        hidden
        accept=".zip,application/zip"
        data-testid="build-zip-input"
        onChange={onZipChosen}
      />
      <input
        ref={(node) => {
          folderInput.current = node;
          // Not in React's types: lets the browser pick a whole folder, with each file's path.
          node?.setAttribute('webkitdirectory', '');
        }}
        type="file"
        hidden
        multiple
        data-testid="build-folder-input"
        onChange={onFolderChosen}
      />

      {stage.name === 'idle' || stage.name === 'done' ? (
        <div
          data-testid="build-drop-area"
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-3 rounded-md border-2 border-dashed border-line bg-surf px-4 py-6 text-center',
            dragging && 'border-acc bg-surf2',
          )}
        >
          <FileArchive aria-hidden className="size-6 text-mute" />
          <p className="text-body-sm text-mute">Drop a ZIP file here, or</p>
          {choiceButtons}
        </div>
      ) : null}

      {stage.name === 'sending' ||
      stage.name === 'paused' ||
      stage.name === 'reconnecting' ||
      stage.name === 'failed' ? (
        <TransferPanel
          stage={stage}
          onPause={() => running.current?.abort(new UploadPausedError())}
          onResume={() => {
            resume(stage.transfer);
          }}
          onCancel={cancel}
          onTryAgain={() => {
            if (chosen.current !== null) {
              start(chosen.current);
            }
          }}
          onChooseAnother={() => {
            setStage({ name: 'idle', refusal: null, notice: null });
          }}
        />
      ) : null}

      {stage.name === 'done' ? (
        <p role="status" className="text-body-sm text-ink">
          “{stage.fileName}” is uploaded. The new build is being checked now.
        </p>
      ) : null}
      {stage.name === 'idle' && stage.notice !== null ? (
        <p role="status" className="text-meta text-mute">
          {stage.notice}
        </p>
      ) : null}
      {stage.name === 'idle' && stage.refusal !== null ? (
        <p role="alert" className="text-meta text-danger">
          {stage.refusal}
        </p>
      ) : null}
    </div>
  );
}

/** The upload under way: its progress and what can be done with it. */
function TransferPanel({
  stage,
  onPause,
  onResume,
  onCancel,
  onTryAgain,
  onChooseAnother,
}: {
  stage: Extract<Stage, { transfer: Transfer }>;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onTryAgain: () => void;
  onChooseAnother: () => void;
}): JSX.Element {
  const { transfer } = stage;
  const percent =
    transfer.totalBytes === 0 ? 0 : Math.floor((transfer.sentBytes / transfer.totalBytes) * 100);
  const speed =
    stage.name === 'sending' && transfer.rate !== null
      ? ` · ${speedText(transfer.rate)} · ${timeLeftText(transfer.totalBytes - transfer.sentBytes, transfer.rate)}`
      : '';
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-surf p-3">
      <p className="truncate text-body-sm text-ink">{transfer.name}</p>
      <div
        role="progressbar"
        aria-label={`Uploading ${transfer.name}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-pill bg-surf2"
      >
        <div
          className="h-full bg-acc-fill transition-[width]"
          style={{ width: `${String(percent)}%` }}
        />
      </div>
      <p className="text-meta text-mute tabular-nums">
        {percent}% · {formatFileSize(transfer.sentBytes)} of {formatFileSize(transfer.totalBytes)}
        {speed}
      </p>
      {stage.name === 'paused' ? (
        <p role="status" className="text-meta text-mute">
          Paused. What has arrived is kept.
        </p>
      ) : null}
      {stage.name === 'reconnecting' ? (
        <p role="status" className="text-meta text-warning">
          The connection dropped. The upload carries on by itself when it is back.
        </p>
      ) : null}
      {stage.name === 'failed' ? (
        <p role="alert" className="text-meta text-danger">
          {stage.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {stage.name === 'sending' ? (
          <Button type="button" size="sm" variant="soft" onClick={onPause}>
            Pause
          </Button>
        ) : null}
        {stage.name === 'paused' || stage.name === 'reconnecting' ? (
          <Button type="button" size="sm" variant="solid" onClick={onResume}>
            Resume
          </Button>
        ) : null}
        {stage.name === 'failed' ? (
          <>
            <Button type="button" size="sm" variant="solid" onClick={onTryAgain}>
              Try again
            </Button>
            <Button type="button" size="sm" variant="soft" onClick={onChooseAnother}>
              Choose another build
            </Button>
          </>
        ) : (
          <Button type="button" size="sm" variant="soft" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

/** The limits, shown before a file is chosen. */
function Rules({
  id,
  limits,
}: {
  id: string;
  limits: ReturnType<typeof useUploadLimits>;
}): JSX.Element {
  if (limits.isError) {
    return (
      <div id={id} className="flex items-center gap-3">
        <p role="alert" className="text-meta text-danger">
          The upload limits could not be loaded.
        </p>
        <Button type="button" size="sm" variant="soft" onClick={() => void limits.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  if (limits.data === undefined) {
    return (
      <p id={id} className="text-meta text-mute">
        Loading the upload limits…
      </p>
    );
  }
  return (
    <p id={id} className="text-meta text-mute">
      {rulesText(limits.data)}
    </p>
  );
}
