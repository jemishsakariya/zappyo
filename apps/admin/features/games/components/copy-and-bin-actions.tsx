'use client';

import type { AdminGame } from '@zappyo/validation';
import { Copy, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { FormSection } from '@/components/form';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { useDuplicateGame } from '../api/games.queries';
import { useMoveToBin } from '../hooks/use-move-to-bin';
import { BIN_TOASTS, moveToBinConfirm } from '../lib/game-bin';

const COPY_FAILED = 'The game could not be copied. Please try again.';

/**
 * The Publication tab's last section (game-management-flow.md Step 12): **Duplicate** (`games.create`)
 * makes a new draft without builds and opens it; **Move to bin** (`games.delete`) asks first, sends the
 * admin to the games list and offers Undo. Nothing for a game already in the bin (the editor's notice offers
 * Restore) or for an admin who may do neither.
 */
export function CopyAndBinActions({ game }: { game: AdminGame }): JSX.Element | null {
  const mayCopy = useCan('games.create');
  const mayDelete = useCan('games.delete');
  const router = useRouter();
  const duplicate = useDuplicateGame();
  const moveToBin = useMoveToBin();

  if (game.deletedAt !== null || (!mayCopy && !mayDelete)) {
    return null;
  }

  async function copy(): Promise<void> {
    try {
      const created = await duplicate.mutateAsync(game.id);
      toast.success(BIN_TOASTS.duplicated(created.title));
      router.push(routes.game(created.id));
    } catch (error) {
      toast.error(error, COPY_FAILED);
    }
  }

  const confirm = moveToBinConfirm(game.title);
  return (
    <FormSection
      title="Copy or remove"
      description="A copy is a new draft with the same details, categories, tags, images and player settings, but no builds."
    >
      <div className="flex flex-wrap gap-3">
        {mayCopy ? (
          <Button variant="soft" disabled={duplicate.isPending} onClick={() => void copy()}>
            <Copy aria-hidden="true" />
            Duplicate
          </Button>
        ) : null}
        {mayDelete ? (
          <ConfirmDialog
            title={confirm.title}
            description={confirm.description}
            confirmLabel={confirm.confirmLabel}
            tone="danger"
            trigger={
              <Button variant="danger">
                <Trash2 aria-hidden="true" />
                Move to bin
              </Button>
            }
            onConfirm={async () => {
              await moveToBin(game);
              router.push(routes.games());
            }}
          />
        ) : null}
      </div>
    </FormSection>
  );
}
