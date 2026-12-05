'use client';

import { Copy, Download } from 'lucide-react';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';

import { recoveryCodesFile } from '../lib/one-time-code';

type RecoveryCodesListProps = {
  codes: readonly string[];
};

const FILE_NAME = 'zappyo-admin-recovery-codes.txt';

/** The recovery codes in a grid, with Copy and Download. Used by enrolment and by "make new codes". */
export function RecoveryCodesList({ codes }: RecoveryCodesListProps): JSX.Element {
  const text = recoveryCodesFile(codes);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Recovery codes copied.');
    } catch {
      toast.error(null, 'Could not copy. Select the codes and copy them by hand.');
    }
  }

  function download(): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    link.click();
    // Give the browser a moment to start the download before the link is freed.
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  return (
    <div className="flex flex-col gap-3">
      <ol
        aria-label="Recovery codes"
        className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-md bg-surf2 p-4 font-mono text-body-sm"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ol>
      <div className="flex gap-2">
        <Button variant="soft" size="sm" onClick={() => void copy()}>
          <Copy aria-hidden="true" />
          Copy
        </Button>
        <Button variant="soft" size="sm" onClick={download}>
          <Download aria-hidden="true" />
          Download
        </Button>
      </div>
    </div>
  );
}
