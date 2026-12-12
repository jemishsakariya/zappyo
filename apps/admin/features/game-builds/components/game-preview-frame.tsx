'use client';

import {
  GamePlayerStage,
  PlayerDebugLogList,
  useGamePlayer,
  usePlayerDebugLog,
  type FrameHosting,
  type GamePlayerEvents,
  type HostedPlayableGame,
} from '@zappyo/game-adapters';
import { Button, cn } from '@zappyo/ui';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { useId, useState, type JSX } from 'react';

/*
 * The preview's player (kyp/adminpanel/game-management-flow.md Step 4): the shared game player with the
 * API's preview address (decision FE-0021), so the frame, its sandbox and the message checks are exactly
 * those of public play. Around it: a device width switcher, Reload, Fullscreen and the player event log.
 */

export const PREVIEW_DEVICES = [
  { value: 'desktop', label: 'Desktop', widthClass: 'max-w-full' },
  { value: 'tablet', label: 'Tablet', widthClass: 'max-w-[820px]' },
  { value: 'phone', label: 'Phone', widthClass: 'max-w-[390px]' },
] as const;

export type PreviewDevice = (typeof PREVIEW_DEVICES)[number]['value'];

export type GamePreviewFrameProps = {
  game: HostedPlayableGame;
  hosting: FrameHosting;
  /** The API's preview address; a new one is used from the next frame on. */
  previewSource: string;
};

/** One player; Reload replaces it with a fresh one (a new React key), whatever state it is in. */
function PreviewPlayer({
  game,
  hosting,
  previewSource,
  events,
  onReload,
}: GamePreviewFrameProps & { events: GamePlayerEvents; onReload: () => void }): JSX.Element {
  const player = useGamePlayer({ game, hosting, previewSource, ...events });
  const isFullscreen = player.fullscreen.mode !== 'off';
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surf">
      <GamePlayerStage player={player} />
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-3 py-2">
        <Button type="button" size="action" variant="soft" onClick={onReload}>
          <RotateCcw aria-hidden="true" className="size-4" />
          Reload
        </Button>
        {player.canFullscreen ? (
          <Button
            type="button"
            size="action"
            variant="soft"
            aria-pressed={isFullscreen}
            onClick={player.fullscreen.toggle}
          >
            {isFullscreen ? (
              <Minimize2 aria-hidden="true" className="size-4" />
            ) : (
              <Maximize2 aria-hidden="true" className="size-4" />
            )}
            Fullscreen
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function DeviceSwitcher({
  device,
  onChange,
}: {
  device: PreviewDevice;
  onChange: (device: PreviewDevice) => void;
}): JSX.Element {
  const name = useId();
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="sr-only">Device width</legend>
      <span aria-hidden="true" className="text-body-sm text-mute">
        Width
      </span>
      {PREVIEW_DEVICES.map((option) => (
        <label
          key={option.value}
          className={cn(
            'cursor-pointer rounded-pill px-3.5 py-1.5 text-meta font-semibold',
            'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-acc',
            device === option.value ? 'bg-ink text-bg' : 'bg-surf2 text-ink',
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={device === option.value}
            onChange={() => {
              onChange(option.value);
            }}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

export function GamePreviewFrame({
  game,
  hosting,
  previewSource,
}: GamePreviewFrameProps): JSX.Element {
  const log = usePlayerDebugLog();
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const [run, setRun] = useState(0);
  const eventsHeading = useId();
  const widthClass = PREVIEW_DEVICES.find((option) => option.value === device)?.widthClass;
  return (
    <div className="flex flex-col gap-4">
      <DeviceSwitcher device={device} onChange={setDevice} />
      <div className={cn('mx-auto w-full', widthClass)} data-device={device}>
        <PreviewPlayer
          key={run}
          game={game}
          hosting={hosting}
          previewSource={previewSource}
          events={log.events}
          onReload={() => {
            setRun((current) => current + 1);
          }}
        />
      </div>
      <section
        aria-labelledby={eventsHeading}
        className="flex flex-col gap-2 rounded-md border border-line bg-surf p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 id={eventsHeading} className="text-body font-semibold text-ink">
            Player events
          </h3>
          <Button type="button" size="sm" variant="soft" onClick={log.clear}>
            Clear
          </Button>
        </div>
        <PlayerDebugLogList entries={log.entries} className="max-h-72 overflow-y-auto" />
      </section>
    </div>
  );
}
