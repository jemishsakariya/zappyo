'use client';

import type { AdminGame, PublishCheck, PublishRequirementKey } from '@zappyo/validation';
import { CircleAlert, CircleCheck, CircleDot } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { useSeoMetadata } from '@/features/seo';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';

import { EDITOR_TABS } from '../lib/editor-tabs';
import { checklistLines, recommendedHints } from '../lib/publication';

function tabLabel(tab: string): string {
  return EDITOR_TABS.find((spec) => spec.tab === tab)?.label ?? tab;
}

/**
 * The publish checklist (game-management-flow.md Step 6): each required line is met or links to the tab
 * that fixes it; the recommended lines are hints that do not block. `refused` holds the keys of the last
 * publish the API refused, so those lines stand out.
 */
export function PublishChecklist({
  game,
  check,
  refused,
}: {
  game: AdminGame;
  check: PublishCheck;
  refused: readonly PublishRequirementKey[];
}): JSX.Element {
  const lines = checklistLines(check.missing, game.integrationMethod, refused);
  // The SEO fields are read only by those who may see them; the others get the hints without them.
  const maySeeSeo = useCan({ anyOf: ['games.edit', 'seo.manage'] });
  const seo = useSeoMetadata('game', game.id, maySeeSeo);
  const hints = recommendedHints(game, seo.data ?? null);
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Required to publish" className="flex flex-col gap-2">
        {lines.map((line) => (
          <li
            key={line.label}
            data-refused={line.wasRefused && !line.isMet ? '' : undefined}
            className={cn(
              'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-surf2 px-3 py-2 text-body-sm',
              line.wasRefused && !line.isMet ? 'ring-2 ring-danger' : undefined,
            )}
          >
            {line.isMet ? (
              <CircleCheck aria-hidden="true" className="size-4 text-success" />
            ) : (
              <CircleAlert aria-hidden="true" className="size-4 text-danger" />
            )}
            <span className="font-medium">{line.label}</span>
            <span className={line.isMet ? 'text-mute' : 'text-danger'}>
              {line.isMet ? 'Done' : 'Missing'}
            </span>
            {line.isMet ? null : (
              <Link
                href={routes.gameTab(game.id, line.tab)}
                className="ml-auto text-acc underline-offset-2 hover:underline"
              >
                Fix on the {tabLabel(line.tab)} tab
              </Link>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <h3 className="text-body-sm font-semibold">Recommended</h3>
        <ul aria-label="Recommended" className="flex flex-col gap-2">
          {hints.map((hint) => (
            <li
              key={hint.label}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 text-body-sm"
            >
              {hint.isMet ? (
                <CircleCheck aria-hidden="true" className="size-4 text-success" />
              ) : (
                <CircleDot aria-hidden="true" className="size-4 text-warning" />
              )}
              <span>{hint.label}</span>
              <span className="text-mute">{hint.isMet ? 'Done' : 'Recommended, not required'}</span>
              {hint.isMet ? null : (
                <Link
                  href={routes.gameTab(game.id, hint.tab)}
                  className="ml-auto text-acc underline-offset-2 hover:underline"
                >
                  Add on the {tabLabel(hint.tab)} tab
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
