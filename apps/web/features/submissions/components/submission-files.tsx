'use client';

import { useEffect, useState, type JSX } from 'react';

import type {
  GameType,
  PublicSubmissionFile,
  SubmissionFileRole,
  SubmissionStatusResult,
} from '@zappyo/validation';
import { Button } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import {
  finishSubmissionUploads,
  type SubmissionUploadAccess,
} from '@/services/submissions.service';

import { useSubmissionUploads } from '../hooks/use-submission-uploads';
import type { FileLimits } from '../lib/file-checks';
import { finishUploadsErrorMessage, missingFilesMessage } from '../lib/submission-messages';
import { FileUploadArea } from './file-upload-area';

export type SubmissionFilesProps = {
  access: SubmissionUploadAccess;
  gameType: GameType;
  limits: FileLimits;
  /** The files the submission already has (the status page after changes were requested). */
  existingFiles?: readonly PublicSubmissionFile[];
  /** Called once the API accepted "files finished", with where the submission now stands. */
  onFinished: (result: SubmissionStatusResult) => void;
  /** The heading level of each upload area's title. */
  headingLevel: 'h3' | 'h4';
};

const STILL_UPLOADING_MESSAGE =
  'Wait for every file to finish uploading, or cancel it, then try again.';
const LEAVE_WARNING = 'Your files are still uploading. Leave the page anyway?';

/** The required roles of a game type: an external game needs no ZIP (decision 0028 section 1). */
export function requiredRoles(gameType: GameType): SubmissionFileRole[] {
  return gameType === 'EXTERNAL_IFRAME' ? ['ICON'] : ['GAME_ZIP', 'ICON'];
}

/** Asks before the page is left while `isOn` (files on their way): nothing could resume them afterwards. */
function useLeaveWarning(isOn: boolean): void {
  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent): string => {
      event.preventDefault();
      return LEAVE_WARNING;
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [isOn]);
}

/**
 * The files of a submission (P6-FE-03, P6-FE-09): the game ZIP (unless the game runs on the developer's
 * own site), the icon and the screenshots, each sent straight to storage, then "Send for review", which
 * tells the API every file is there.
 */
export function SubmissionFiles({
  access,
  gameType,
  limits,
  existingFiles = [],
  onFinished,
  headingLevel,
}: SubmissionFilesProps): JSX.Element {
  const uploads = useSubmissionUploads(access, existingFiles);
  const [failure, setFailure] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const needsZip = gameType !== 'EXTERNAL_IFRAME';
  useLeaveWarning(uploads.isBusy);

  async function finish(): Promise<void> {
    setFailure(null);
    if (uploads.isBusy) {
      setFailure(STILL_UPLOADING_MESSAGE);
      return;
    }
    const present = new Set(
      uploads.entries.filter((entry) => entry.stage === 'done').map((entry) => entry.role),
    );
    const missing = requiredRoles(gameType).filter((role) => !present.has(role));
    if (missing.length > 0) {
      setFailure(missingFilesMessage(missing));
      return;
    }
    setIsSending(true);
    try {
      onFinished(await finishSubmissionUploads(access));
    } catch (error) {
      setFailure(finishUploadsErrorMessage(error));
      setIsSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {needsZip ? (
        <FileUploadArea
          fileRole="GAME_ZIP"
          title="Game ZIP file"
          chooseLabel="Choose a ZIP file"
          isRequired
          limits={limits}
          uploads={uploads}
          headingLevel={headingLevel}
        />
      ) : null}
      <FileUploadArea
        fileRole="ICON"
        title="Icon"
        chooseLabel="Choose an icon"
        isRequired
        limits={limits}
        uploads={uploads}
        headingLevel={headingLevel}
      />
      <FileUploadArea
        fileRole="SCREENSHOT"
        title="Screenshots"
        chooseLabel="Choose screenshots"
        isRequired={false}
        limits={limits}
        uploads={uploads}
        headingLevel={headingLevel}
      />
      <div className="flex flex-col items-start gap-3 border-t border-line pt-5">
        {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
        <Button
          type="button"
          variant="accent"
          size="lg"
          disabled={isSending}
          onClick={() => void finish()}
        >
          {isSending ? 'Sending…' : 'Send for review'}
        </Button>
      </div>
    </div>
  );
}
