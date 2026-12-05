import { LoaderCircle } from 'lucide-react';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

type FormActionBarProps = {
  isDirty: boolean;
  isSaving: boolean;
  saveLabel: string;
  /** Cancel is shown only when there is somewhere to go back to. */
  onCancel?: (() => void) | undefined;
};

/**
 * Sticky at the bottom of the form (kyp/adminpanel/ui-ux.md section 5): "Unsaved changes" on the left,
 * Cancel and Save on the right. Save is the only primary button and is disabled while nothing changed.
 */
export function FormActionBar({
  isDirty,
  isSaving,
  saveLabel,
  onCancel,
}: FormActionBarProps): JSX.Element {
  return (
    <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-bg/95 px-1 py-3 backdrop-blur-sm">
      <p role="status" className="text-body-sm text-mute">
        {isDirty && !isSaving ? 'Unsaved changes' : ''}
      </p>
      <div className="flex gap-2">
        {onCancel === undefined ? null : (
          <Button variant="soft" onClick={onCancel} disabled={isSaving}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          variant="accent"
          disabled={!isDirty || isSaving}
          aria-keyshortcuts="Control+S Meta+S"
        >
          {isSaving ? (
            <>
              <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
              Saving…
            </>
          ) : (
            saveLabel
          )}
        </Button>
      </div>
    </div>
  );
}
