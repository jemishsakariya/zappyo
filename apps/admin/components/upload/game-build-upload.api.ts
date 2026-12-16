import type { UploadProgress } from '@zappyo/upload-client';
import type { CompletedUpload } from '@zappyo/validation';

import { apiClient } from '@/services/api-client';
import { resumeFolder, uploadFolder, type FolderFile } from '@/services/folder-upload-client';
import { resumeFile, uploadFile } from '@/services/upload-client';

/*
 * Plain calls for the build upload widget (kyp/backend/api-design.md, uploads): send a ZIP or a folder,
 * carry on with an open session, and delete one. No React here.
 */

/** What the admin chose to send. */
export type ChosenBuild =
  { kind: 'ZIP'; file: File } | { kind: 'FOLDER'; folderName: string; files: FolderFile[] };

export type BuildSendOptions = {
  gameId: string;
  chosen: ChosenBuild;
  signal: AbortSignal;
  onProgress: (progress: UploadProgress) => void;
  /** The open session's id, for pause, resume and cancel. */
  onSessionOpened: (uploadSessionId: string) => void;
};

/** Opens a `GAME_BUILD` session for the chosen ZIP or folder and sends it. Resolves with the new build. */
export function sendBuild({
  gameId,
  chosen,
  signal,
  onProgress,
  onSessionOpened,
}: BuildSendOptions): Promise<CompletedUpload> {
  const opened = (session: { id: string }): void => {
    onSessionOpened(session.id);
  };
  if (chosen.kind === 'ZIP') {
    return uploadFile({
      api: apiClient,
      file: chosen.file,
      session: {
        purpose: 'GAME_BUILD',
        kind: 'ZIP',
        gameId,
        fileName: chosen.file.name,
        sizeBytes: chosen.file.size,
      },
      signal,
      onProgress,
      onSessionOpened: opened,
      resumable: true,
    });
  }
  return uploadFolder({
    api: apiClient,
    gameId,
    folderName: chosen.folderName,
    files: chosen.files,
    signal,
    onProgress,
    onSessionOpened: opened,
  });
}

/** Carries on with the open session after a pause or a lost connection. */
export function resumeBuild({
  uploadSessionId,
  chosen,
  signal,
  onProgress,
}: Omit<BuildSendOptions, 'gameId' | 'onSessionOpened'> & {
  uploadSessionId: string;
}): Promise<CompletedUpload> {
  if (chosen.kind === 'ZIP') {
    return resumeFile({
      api: apiClient,
      uploadSessionId,
      file: chosen.file,
      signal,
      onProgress,
      resumable: true,
    });
  }
  return resumeFolder({ api: apiClient, uploadSessionId, files: chosen.files, signal, onProgress });
}

/** `DELETE /upload-sessions/{id}`: a cancelled upload's parts are removed at once. */
export function deleteUploadSession(uploadSessionId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', `/upload-sessions/${uploadSessionId}`);
}
