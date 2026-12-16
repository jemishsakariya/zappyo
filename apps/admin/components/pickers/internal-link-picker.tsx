'use client';

import { publicPaths } from '@zappyo/validation';
import { Gamepad2 } from 'lucide-react';
import { useId, useRef, useState, type JSX } from 'react';

import { Button, Select } from '@zappyo/ui';

import { useCan } from '@/hooks/use-can';

import { categoryPathOptions } from './catalogue';
import { useCategoryTreeChoices } from './catalogue.queries';
import { GamePickerDialog } from './game-picker';

/*
 * The internal link picker (P4-AD-12, plan change P4-PL-01): in the rich-text link dialog, a link to a
 * published game or a visible category, chosen by name instead of typed. It writes the address the website
 * uses (`publicPaths`), and the chosen name as the text when nothing is selected. Both lists are read with
 * `games.view` (`GET /games`, `GET /categories`); without it the picker is not offered.
 */

/** A chosen link: the website path and the name to show when no text is selected. */
export type InternalLink = { href: string; text: string };

type InternalLinkPickerProps = { onChoose: (link: InternalLink) => void };

export function InternalLinkPicker({ onChoose }: InternalLinkPickerProps): JSX.Element | null {
  const mayRead = useCan('games.view');
  return mayRead ? <Choices onChoose={onChoose} /> : null;
}

/** The game button and the category select; their lists are read only for an admin who may. */
function Choices({ onChoose }: InternalLinkPickerProps): JSX.Element {
  const categoryId = useId();
  const [gamesOpen, setGamesOpen] = useState(false);
  const gameButton = useRef<HTMLElement | null>(null);
  const tree = useCategoryTreeChoices();
  const categories = (tree.data ?? []).filter((category) => category.isVisible);
  const paths = categoryPathOptions(tree.data ?? []);

  return (
    <fieldset className="flex flex-col gap-3 rounded-md border border-line p-3">
      <legend className="px-1 text-body-sm font-semibold text-ink">
        Link to a game or category
      </legend>
      <div className="flex flex-wrap items-end gap-3">
        <Button
          type="button"
          variant="soft"
          onClick={(event) => {
            gameButton.current = event.currentTarget;
            setGamesOpen(true);
          }}
        >
          <Gamepad2 aria-hidden="true" />
          Choose a game…
        </Button>
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <label htmlFor={categoryId} className="text-meta text-mute">
            Category
          </label>
          <Select
            id={categoryId}
            value=""
            onChange={(event) => {
              const chosen = categories.find((category) => category.id === event.target.value);
              if (chosen !== undefined) {
                onChoose({ href: publicPaths.category(chosen.slug), text: chosen.name });
              }
            }}
          >
            <option value="">Choose a category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {paths.find((path) => path.value === category.id)?.label ?? category.name}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <GamePickerDialog
        open={gamesOpen}
        onOpenChange={setGamesOpen}
        title="Link to a game"
        selected={[]}
        limit={1}
        publishedOnly
        pickLabel="Link this game"
        returnFocusTo={gameButton}
        onPick={(games) => {
          const game = games[0];
          if (game !== undefined) {
            onChoose({ href: publicPaths.game(game.slug), text: game.title });
          }
        }}
      />
    </fieldset>
  );
}
