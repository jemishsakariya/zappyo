import { deviceLine } from '@zappyo/game-adapters';
import type { PublicGame } from '@zappyo/validation';
import { KeyCap, TagPill } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { RichText } from '@/components/rich-text';
import {
  formatCompactCount,
  formatRelativeDate,
  GameRating,
  hasRichText,
} from '@/features/catalog';
import { FaqGroups } from '@/features/faq';
import { routes } from '@/lib/routes';

import {
  ageName,
  engineName,
  formatReleaseMonth,
  languageName,
  lastUpdatedAt,
} from '../lib/game-details';

import { GameScreenshots } from './game-screenshots';

export type GameInfoPanelProps = {
  game: PublicGame;
  /** The time of the request, for "Updated … ago" (passed in so a test gives the same answer). */
  now: Date;
  /** Drawn at the right end of the credits row: the game page's "Report a problem" (P6-FE-08). */
  reportAction?: ReactNode;
};

function Block({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="text-title-card">{title}</h2>
      {children}
    </section>
  );
}

/** One rich-text block with its heading; nothing when the admins left it empty. */
function RichBlock({ title, html }: { title: string; html: string }): JSX.Element | null {
  if (!hasRichText(html)) {
    return null;
  }
  return (
    <Block title={title}>
      <RichText html={html} className="text-body-sm text-mute" />
    </Block>
  );
}

/** "4.0 rating · 4.7M plays · Updated 20 days ago · Godot": only the facts the game has. */
function MetaRow({ game, now }: { game: PublicGame; now: Date }): JSX.Element {
  const engine = engineName(game.play.engine);
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-mute">
      <GameRating rating={game.rating} />
      {game.playsCount > 0 ? <span>{formatCompactCount(game.playsCount)} plays</span> : null}
      <span>Updated {formatRelativeDate(lastUpdatedAt(game), now)}</span>
      {engine === null ? null : <span>{engine}</span>}
    </p>
  );
}

function Pills({ game }: { game: PublicGame }): JSX.Element | null {
  if (game.categories.length === 0 && game.tags.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Categories and tags" className="flex flex-wrap gap-2">
      {game.categories.map((category) => (
        <li key={category.slug}>
          <TagPill
            href={routes.category(category.slug)}
            label={category.name}
            surface="category"
            {...(category.colorHue === null
              ? { className: 'bg-surf2' }
              : { hue: category.colorHue })}
            linkComponent={Link}
          />
        </li>
      ))}
      {game.tags.map((tag) => (
        <li key={tag.slug}>
          <TagPill href={routes.tag(tag.slug)} label={tag.name} linkComponent={Link} />
        </li>
      ))}
    </ul>
  );
}

function Details({ game }: { game: PublicGame }): JSX.Element {
  const rows: [string, string][] = [
    ['Plays on', deviceLine(game.play)],
    ['Age rating', ageName(game.ageClassification)],
    ['Language', languageName(game.language)],
  ];
  return (
    <Block title="Details">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-body-sm">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-mute">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Block>
  );
}

/** "Developer: Kite & Co. · Publisher: … · Released Jul 2026", from what the game has. */
function creditParts(game: PublicGame): ReactNode[] {
  const parts: ReactNode[] = [];
  if (game.developerName !== '') {
    parts.push(
      <span key="developer">
        Developer:{' '}
        {game.developerWebsite === null ? (
          game.developerName
        ) : (
          <a
            href={game.developerWebsite}
            rel="nofollow noopener noreferrer"
            className="text-acc hover:underline"
          >
            {game.developerName}
          </a>
        )}
      </span>,
    );
  }
  if (game.publisher !== '' && game.publisher !== game.developerName) {
    parts.push(<span key="publisher">Publisher: {game.publisher}</span>);
  }
  if (game.releasedAt !== null) {
    parts.push(<span key="released">Released {formatReleaseMonth(game.releasedAt)}</span>);
  }
  return parts;
}

/**
 * The footer row (ui-ux-design-system.md 7.4): the credits on the left and the report action on the
 * right; nothing when there is neither.
 */
function Credits({
  game,
  reportAction = null,
}: {
  game: PublicGame;
  reportAction?: ReactNode;
}): JSX.Element | null {
  const parts = creditParts(game);
  if (parts.length === 0 && reportAction === null) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line pt-4">
      {parts.length === 0 ? null : (
        <p className="flex flex-wrap gap-x-1.5 text-meta-sm text-mute">
          {parts.flatMap((part, index) =>
            index === 0 ? [part] : [<span key={`dot-${String(index)}`}>·</span>, part],
          )}
        </p>
      )}
      {reportAction === null ? null : <div className="ml-auto flex">{reportAction}</div>}
    </div>
  );
}

/**
 * Everything the game page says about a game (ui-ux-design-system.md 7.4, `GameInfoPanel`): the `h1` and the
 * meta row, the description, "How to play" beside "Controls", features, tips, screenshots, the details, the
 * category and tag pills, the game's FAQ (P4-FE-10) and the credits. A block the game has no content for is
 * not drawn. A server component, so all of it is in the page's HTML; rich text goes through `RichText`, which
 * cleans it again. The game page puts "Report a problem" at the end of the credits row (`reportAction`).
 */
export function GameInfoPanel({ game, now, reportAction }: GameInfoPanelProps): JSX.Element {
  const hasHowToPlay = hasRichText(game.howToPlayHtml);
  const hasControls = game.controls.length > 0;
  return (
    <section className="flex flex-col gap-6 rounded-[22px] bg-surf p-5 sm:p-7">
      <div className="flex flex-col gap-3">
        <h1 className="text-display-game">{game.title}</h1>
        <MetaRow game={game} now={now} />
        {hasRichText(game.longDescriptionHtml) ? (
          <RichText html={game.longDescriptionHtml} />
        ) : (
          <p className="max-w-180 text-body-lg">{game.shortDescription}</p>
        )}
      </div>
      {hasHowToPlay || hasControls ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-6">
          <RichBlock title="How to play" html={game.howToPlayHtml} />
          {hasControls ? (
            <Block title="Controls">
              <ul className="flex flex-col gap-2">
                {game.controls.map((control) => (
                  <li key={`${control.key} ${control.action}`}>
                    <KeyCap keys={control.key} action={control.action} />
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
        </div>
      ) : null}
      <RichBlock title="Features" html={game.featuresHtml} />
      <RichBlock title="Tips and tricks" html={game.tipsHtml} />
      {hasRichText(game.additionalContentHtml) ? (
        <RichText html={game.additionalContentHtml} />
      ) : null}
      {game.screenshots.length > 0 ? (
        <Block title="Screenshots">
          <GameScreenshots screenshots={game.screenshots} />
        </Block>
      ) : null}
      <Details game={game} />
      <Pills game={game} />
      {game.faqs.length === 0 ? null : (
        <Block title="FAQ">
          <FaqGroups groups={game.faqs} titleLevel="h3" showTitles={game.faqs.length > 1} />
        </Block>
      )}
      <Credits game={game} reportAction={reportAction} />
    </section>
  );
}
