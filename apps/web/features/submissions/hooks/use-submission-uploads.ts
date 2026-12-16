'use client';

import { ConnectionLostError, UploadPausedError, type UploadProgress } from '@zappyo/upload-client';
import type {
  CompletedSubmissionUpload,
  PublicSubmissionFile,
  SubmissionFileRole,
} from '@zappyo/validation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  abortSubmissionUpload,
  removeSubmissionFile,
  type SubmissionUploadAccess,
} from '@/services/submissions.service';

import { uploadErrorMessage } from '../lib/submission-messages';
import { resumeSubmissionFile, uploadSubmissionFile } from '../lib/submission-upload-api';

/*
 * The files of one submission while they upload (P6-FE-03): each chosen file starts at once and goes
 * straight to storage. Pause keeps what arrived and Resume carries on from there; a dropped connection
 * waits and carries on by itself when the browser is back online; Cancel deletes the upload; Try again
 * starts a failed one over. A new game ZIP or icon replaces the earlier one once it is complete (the API
 * deletes the earlier file then).
 */

/** How often a dropped upload tries to carry on while the browser has not said it is back online. */
export const RECONNECT_EVERY_MS = 10_000;

/** Where one file is. */
export type UploadStage = 'sending' | 'paused' | 'reconnecting' | 'failed' | 'done';

/** One file of the submission as the upload area shows it. */
export type UploadEntry = {
  /** Stable for the list. */
  key: string;
  role: SubmissionFileRole;
  fileName: string;
  sizeBytes: number;
  stage: UploadStage;
  sentBytes: number;
  /** Why it failed, or why it could not be removed. */
  message: string | null;
  /** The submission file it became; `null` until complete. */
  fileId: string | null;
};

/** What the upload areas get from `useSubmissionUploads`. */
export type SubmissionUploads = {
  entries: readonly UploadEntry[];
  /** Some file is still on its way (sending, paused or waiting for the connection). */
  isBusy: boolean;
  add: (role: SubmissionFileRole, file: File) => void;
  pause: (key: string) => void;
  resume: (key: string) => void;
  cancel: (key: string) => void;
  retry: (key: string) => void;
  remove: (key: string) => Promise<void>;
};

/** What the hook keeps beside each entry, outside React state. */
type Runtime = {
  file: File | null;
  controller: AbortController | null;
  uploadSessionId: string | null;
};

const SINGLE_FILE_ROLES: ReadonlySet<SubmissionFileRole> = new Set(['GAME_ZIP', 'ICON']);

const IN_FLIGHT: ReadonlySet<UploadStage> = new Set(['sending', 'paused', 'reconnecting']);

/** The entry of a file the submission already has (the status page). */
function entryOfFile(file: PublicSubmissionFile): UploadEntry {
  return {
    key: file.id,
    role: file.role,
    fileName: file.fileName,
    sizeBytes: file.sizeBytes,
    stage: 'done',
    sentBytes: file.sizeBytes,
    message: null,
    fileId: file.id,
  };
}

let nextKey = 0;

function newKey(): string {
  nextKey += 1;
  return `upload-${String(nextKey)}`;
}

/** The uploads of the submission `access` opens, starting from the files it already has. */
export function useSubmissionUploads(
  { submissionId, uploadToken }: SubmissionUploadAccess,
  existingFiles: readonly PublicSubmissionFile[] = [],
): SubmissionUploads {
  // One object for as long as the token is the same: the effects below follow it.
  const access = useMemo(() => ({ submissionId, uploadToken }), [submissionId, uploadToken]);
  const [entries, setEntries] = useState<UploadEntry[]>(() => existingFiles.map(entryOfFile));
  const runtimes = useRef(new Map<string, Runtime>());

  const update = useCallback((key: string, change: Partial<UploadEntry>): void => {
    setEntries((now) => now.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)));
  }, []);

  const drop = useCallback((key: string): void => {
    runtimes.current.delete(key);
    setEntries((now) => now.filter((entry) => entry.key !== key));
  }, []);

  /** A complete ZIP or icon: the API deleted the earlier file of its role, so its entry goes too. */
  const replaceEarlier = useCallback((key: string, role: SubmissionFileRole): void => {
    if (!SINGLE_FILE_ROLES.has(role)) {
      return;
    }
    setEntries((now) =>
      now.filter((entry) => entry.key === key || entry.role !== role || entry.stage !== 'done'),
    );
  }, []);

  /** Runs one go of an upload (the first, a retry or a resume) and moves to the stage its end calls for. */
  const run = useCallback(
    async (
      key: string,
      role: SubmissionFileRole,
      go: (signal: AbortSignal) => Promise<CompletedSubmissionUpload>,
    ): Promise<void> => {
      const runtime = runtimes.current.get(key);
      if (runtime === undefined || runtime.controller !== null) {
        return;
      }
      const controller = new AbortController();
      runtime.controller = controller;
      update(key, { stage: 'sending', message: null });
      try {
        const completed = await go(controller.signal);
        runtime.uploadSessionId = null;
        update(key, { stage: 'done', fileId: completed.fileId });
        replaceEarlier(key, role);
      } catch (error) {
        if (controller.signal.reason instanceof UploadPausedError) {
          update(key, { stage: 'paused' });
        } else if (error instanceof ConnectionLostError) {
          runtime.uploadSessionId = error.uploadSessionId;
          update(key, { stage: 'reconnecting' });
        } else if (controller.signal.aborted) {
          // Cancelled: the client deleted the session.
          drop(key);
        } else {
          runtime.uploadSessionId = null;
          update(key, { stage: 'failed', sentBytes: 0, message: uploadErrorMessage(error) });
        }
      } finally {
        if (runtime.controller === controller) {
          runtime.controller = null;
        }
      }
    },
    [drop, replaceEarlier, update],
  );

  const progressOf = useCallback(
    (key: string) =>
      ({ sentBytes }: UploadProgress): void => {
        update(key, { sentBytes });
      },
    [update],
  );

  const start = useCallback(
    (key: string, role: SubmissionFileRole, file: File): void => {
      const runtime = runtimes.current.get(key);
      if (runtime === undefined) {
        return;
      }
      runtime.uploadSessionId = null;
      void run(key, role, (signal) =>
        uploadSubmissionFile({
          access,
          role,
          file,
          signal,
          onProgress: progressOf(key),
          onSessionOpened: (session) => {
            runtime.uploadSessionId = session.id;
          },
        }),
      );
    },
    [access, progressOf, run],
  );

  const add = useCallback(
    (role: SubmissionFileRole, file: File): void => {
      if (SINGLE_FILE_ROLES.has(role)) {
        // A new choice replaces a ZIP or icon still on its way.
        for (const entry of entries) {
          if (entry.role === role && entry.stage !== 'done') {
            runtimes.current.get(entry.key)?.controller?.abort();
            const sessionId = runtimes.current.get(entry.key)?.uploadSessionId ?? null;
            if (sessionId !== null) {
              void abortSubmissionUpload(access, sessionId).catch(() => undefined);
            }
            drop(entry.key);
          }
        }
      }
      const key = newKey();
      runtimes.current.set(key, { file, controller: null, uploadSessionId: null });
      setEntries((now) => [
        ...now,
        {
          key,
          role,
          fileName: file.name,
          sizeBytes: file.size,
          stage: 'sending',
          sentBytes: 0,
          message: null,
          fileId: null,
        },
      ]);
      start(key, role, file);
    },
    [access, drop, entries, start],
  );

  const entryOf = useCallback(
    (key: string): UploadEntry | undefined => entries.find((entry) => entry.key === key),
    [entries],
  );

  const pause = useCallback((key: string): void => {
    runtimes.current.get(key)?.controller?.abort(new UploadPausedError());
  }, []);

  const resume = useCallback(
    (key: string): void => {
      const runtime = runtimes.current.get(key);
      const entry = entryOf(key);
      const uploadSessionId = runtime?.uploadSessionId ?? null;
      const file = runtime?.file ?? null;
      if (entry === undefined || uploadSessionId === null || file === null) {
        return;
      }
      void run(key, entry.role, (signal) =>
        resumeSubmissionFile({
          access,
          uploadSessionId,
          file,
          signal,
          onProgress: progressOf(key),
          onSessionOpened: () => undefined,
        }),
      );
    },
    [access, entryOf, progressOf, run],
  );

  const cancel = useCallback(
    (key: string): void => {
      const runtime = runtimes.current.get(key);
      if (runtime !== undefined && runtime.controller !== null) {
        runtime.controller.abort();
        return;
      }
      const uploadSessionId = runtime?.uploadSessionId ?? null;
      if (uploadSessionId !== null) {
        void abortSubmissionUpload(access, uploadSessionId).catch(() => undefined);
      }
      drop(key);
    },
    [access, drop],
  );

  const retry = useCallback(
    (key: string): void => {
      const entry = entryOf(key);
      const file = runtimes.current.get(key)?.file ?? null;
      if (entry?.stage === 'failed' && file !== null) {
        update(key, { sentBytes: 0 });
        start(key, entry.role, file);
      }
    },
    [entryOf, start, update],
  );

  const remove = useCallback(
    async (key: string): Promise<void> => {
      const entry = entryOf(key);
      if (entry === undefined) {
        return;
      }
      if (entry.fileId === null) {
        cancel(key);
        return;
      }
      try {
        await removeSubmissionFile(access, entry.fileId);
        drop(key);
      } catch (error) {
        update(key, { message: uploadErrorMessage(error) });
      }
    },
    [access, cancel, drop, entryOf, update],
  );

  // After a dropped connection: carry on as soon as the browser is back online, and try now and then in
  // case it never says so.
  const waiting = entries
    .filter((entry) => entry.stage === 'reconnecting')
    .map((entry) => entry.key)
    .join(' ');
  useEffect(() => {
    if (waiting === '') {
      return undefined;
    }
    const tryAgain = (): void => {
      for (const key of waiting.split(' ')) {
        resume(key);
      }
    };
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        tryAgain();
      }
    }, RECONNECT_EVERY_MS);
    window.addEventListener('online', tryAgain);
    return () => {
      window.removeEventListener('online', tryAgain);
      window.clearInterval(timer);
    };
  }, [waiting, resume]);

  // Leaving the page stops what is still on its way and deletes its uploads: nothing would resume them.
  useEffect(() => {
    const open = runtimes.current;
    return () => {
      for (const runtime of open.values()) {
        if (runtime.controller !== null) {
          runtime.controller.abort();
        } else if (runtime.uploadSessionId !== null) {
          void abortSubmissionUpload(access, runtime.uploadSessionId).catch(() => undefined);
        }
      }
    };
  }, [access]);

  return {
    entries,
    isBusy: entries.some((entry) => IN_FLIGHT.has(entry.stage)),
    add,
    pause,
    resume,
    cancel,
    retry,
    remove,
  };
}
