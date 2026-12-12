import { SLUG_MAX_LENGTH, type IntegrationMethod } from '@zappyo/validation';

import type { RadioOption } from '@/components/form';
import type { GameEditorTab } from '@/lib/routes';

import { INTEGRATION_METHOD_LABELS } from './game-labels';

/**
 * The four ways a game reaches Zappyo (kyp/project-understanding.md section 5.1), each with the one line of
 * help the create form shows under it.
 */
export const INTEGRATION_METHOD_OPTIONS: readonly (RadioOption & { value: IntegrationMethod })[] = [
  {
    value: 'ZIP_UPLOAD',
    label: INTEGRATION_METHOD_LABELS.ZIP_UPLOAD,
    hint: 'One ZIP file of a finished web export: Unity WebGL, HTML5, Phaser, Godot and others.',
  },
  {
    value: 'FOLDER_UPLOAD',
    label: INTEGRATION_METHOD_LABELS.FOLDER_UPLOAD,
    hint: 'The exported game folder itself, with its files and subfolders as they are.',
  },
  {
    value: 'EXTERNAL_URL',
    label: INTEGRATION_METHOD_LABELS.EXTERNAL_URL,
    hint: 'A game another site hosts, shown in a frame. The site must allow it on its HTTPS address.',
  },
  {
    value: 'CUSTOM',
    label: INTEGRATION_METHOD_LABELS.CUSTOM,
    hint: 'An uploaded build that needs its own entry point, permissions or runtime settings.',
  },
];

/**
 * Where the editor opens for a new game: its first task. A hosted game needs a build; an external game
 * needs its address, which is on the Game configuration tab.
 */
export function landingTab(method: IntegrationMethod): GameEditorTab {
  return method === 'EXTERNAL_URL' ? 'configuration' : 'builds';
}

/**
 * A slug like `slug` that is not in `taken`: `car-racing-2`, then `-3` and so on, shortened at the end so
 * it stays within the slug length. The API checks again when the game is saved.
 */
export function suggestSlug(slug: string, taken: ReadonlySet<string>): string {
  for (let number = 2; ; number += 1) {
    const ending = `-${number}`;
    const start = slug.slice(0, SLUG_MAX_LENGTH - ending.length).replace(/-+$/, '');
    const candidate = `${start}${ending}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}
