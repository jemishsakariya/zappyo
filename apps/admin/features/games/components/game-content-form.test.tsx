import { render, screen, waitFor, within } from '@testing-library/react';
import type {
  AdminFaqGroup,
  AdminGame,
  ListFaqGroupsQuery,
  PermissionKey,
  PublishCheck,
  UpdateGameBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { PanelConfigProvider } from '@/components/providers/panel-config';
import { RichTextViewer } from '@/components/rich-text/rich-text-viewer';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { onePage } from '@/test/blog-samples';
import { sampleGameFaqGroup } from '@/test/faq-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameContentTab } from './game-content-form';
import { GameEditorShell } from './game-editor-shell';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  updateGame: vi.fn<(gameId: string, body: UpdateGameBody) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const faqsApi = vi.hoisted(() => ({
  listFaqGroups: vi.fn<(params: ListFaqGroupsQuery) => Promise<ListResult<AdminFaqGroup>>>(),
}));
vi.mock('@/features/faqs/api/faqs.api', () => faqsApi);

// The real editor is tested on its own; here a plain text box holds the HTML.
vi.mock('@/components/rich-text', () => ({
  RichTextField: ({
    name,
    label,
    readOnly,
    tables,
  }: {
    name: string;
    label: string;
    readOnly?: boolean;
    tables?: boolean;
  }): JSX.Element => {
    const { control } = useFormContext();
    const { field } = useController({ control, name });
    return (
      <label>
        {label}
        <textarea
          readOnly={readOnly}
          data-tables={tables === true ? 'yes' : 'no'}
          value={typeof field.value === 'string' ? field.value : ''}
          onChange={(event) => {
            field.onChange(event.target.value);
          }}
        />
      </label>
    );
  },
}));

const GAME_ID = '01900000-0000-7000-8000-0000000000d1';
const LOADED_AT = '2026-12-01T10:00:00.000Z';
const SAVED_AT = '2026-12-02T10:00:00.000Z';

const GAME = sampleAdminGame({
  id: GAME_ID,
  updatedAt: LOADED_AT,
  howToPlayHtml: '<p>Reach the flag.</p>',
  featuresHtml: '<ul><li>Three worlds</li></ul>',
  tipsHtml: '',
  additionalContentHtml: '',
  controls: [
    { key: 'Space', action: 'Jump' },
    { key: 'Arrows', action: 'Move' },
  ],
});

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'Refused.', requestId: 'req-5' });
}

function renderTab(
  permissions: readonly PermissionKey[] = ['games.view', 'games.edit'],
): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={GAME_ID}>
        <GameContentTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
}

const form = () => screen.getByRole('form', { name: 'Content' });
const controls = () => within(form()).getByRole('group', { name: 'Controls' });

function box(name: string): HTMLInputElement | HTMLTextAreaElement {
  const element = within(form()).getByLabelText(name);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error(`${name} is not a text box.`);
  }
  return element;
}

/** The control rows as "key: action", in order. */
function rows(): string[] {
  const list = within(controls()).queryByRole('list', { name: 'Controls' });
  return list === null
    ? []
    : within(list)
        .getAllByRole('listitem')
        .map((row) => {
          const [key, action] = within(row).getAllByRole('textbox');
          return `${key?.getAttribute('value') ?? ''}: ${action?.getAttribute('value') ?? ''}`;
        });
}

function lastBody(): UpdateGameBody {
  const body = api.updateGame.mock.lastCall?.[1];
  if (body === undefined) {
    throw new Error('Nothing was saved.');
  }
  return body;
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME_ID}/content`);
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.getGame.mockResolvedValue(GAME);
  faqsApi.listFaqGroups
    .mockReset()
    .mockResolvedValue(onePage([sampleGameFaqGroup({ gameId: GAME_ID, isVisible: true })]));
  api.getPublishCheck.mockResolvedValue({ isReady: true, missing: [] });
  api.updateGame.mockImplementation((_gameId, body) =>
    Promise.resolve({
      ...GAME,
      howToPlayHtml: body.howToPlayHtml ?? GAME.howToPlayHtml,
      featuresHtml: body.featuresHtml ?? GAME.featuresHtml,
      tipsHtml: body.tipsHtml ?? GAME.tipsHtml,
      additionalContentHtml: body.additionalContentHtml ?? GAME.additionalContentHtml,
      controls: body.controls ?? GAME.controls,
      updatedAt: SAVED_AT,
    }),
  );
  toast.clear();
});

describe('the Content tab', () => {
  it('shows the saved sections and the controls in order', async () => {
    renderTab();
    await screen.findByRole('form', { name: 'Content' });
    expect(box('How to play').value).toBe('<p>Reach the flag.</p>');
    expect(box('Features').value).toBe('<ul><li>Three worlds</li></ul>');
    expect(box('Tips and tricks').value).toBe('');
    // Only the last section offers tables.
    expect(box('More about the game').dataset.tables).toBe('yes');
    expect(box('How to play').dataset.tables).toBe('no');
    expect(rows()).toEqual(['Space: Jump', 'Arrows: Move']);
    expect(box('Control 1 key').value).toBe('Space');
    expect(within(controls()).getByText('2 of 30')).toBeDefined();
    expect(within(controls()).getByText(/Empty rows are not saved\./)).toBeDefined();
  });

  it('adds, edits, reorders and removes control rows, leaving empty rows out of the save', async () => {
    const user = renderTab();
    await screen.findByRole('form', { name: 'Content' });

    await user.click(within(controls()).getByRole('button', { name: 'Add a control' }));
    // The new row's key box takes the focus.
    expect(document.activeElement).toBe(box('Control 3 key'));
    await user.type(box('Control 3 key'), 'Shift');
    await user.type(box('Control 3 action'), 'Run');
    await user.click(within(controls()).getByRole('button', { name: 'Add a control' }));
    await user.click(within(controls()).getByRole('button', { name: 'Add a control' }));
    await user.type(box('Control 5 action'), '   ');
    expect(within(controls()).getByText('5 of 30')).toBeDefined();

    await user.clear(box('Control 2 action'));
    await user.type(box('Control 2 action'), 'Steer');
    await user.click(within(controls()).getByRole('button', { name: 'Move Control 3 up' }));
    expect(rows()).toEqual(['Space: Jump', 'Shift: Run', 'Arrows: Steer', ': ', ':    ']);
    await user.click(within(controls()).getByRole('button', { name: 'Remove Control 1' }));
    // After a Remove, the focus goes to Add.
    expect(document.activeElement).toBe(
      within(controls()).getByRole('button', { name: 'Add a control' }),
    );
    await user.clear(box('How to play'));
    await user.type(box('How to play'), 'Run to the flag.');

    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Game saved')).toBeDefined();
    expect(api.updateGame).toHaveBeenCalledWith(GAME_ID, {
      howToPlayHtml: 'Run to the flag.',
      controls: [
        { key: 'Shift', action: 'Run' },
        { key: 'Arrows', action: 'Steer' },
      ],
      featuresHtml: '<ul><li>Three worlds</li></ul>',
      tipsHtml: '',
      additionalContentHtml: '',
      updatedAt: LOADED_AT,
    });
    // The form now shows what was saved: the empty rows are gone.
    expect(rows()).toEqual(['Shift: Run', 'Arrows: Steer']);

    await user.click(within(controls()).getByRole('button', { name: 'Remove Control 2' }));
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(2);
    });
    expect(lastBody()).toMatchObject({
      controls: [{ key: 'Shift', action: 'Run' }],
      updatedAt: SAVED_AT,
    });
  });

  it('stops offering Add once there are 30 rows, and offers it again after a Remove', async () => {
    api.getGame.mockResolvedValue({
      ...GAME,
      controls: Array.from({ length: 30 }, (_, index) => ({
        key: `K${String(index + 1)}`,
        action: 'Act',
      })),
    });
    const user = renderTab();
    await screen.findByRole('form', { name: 'Content' });
    expect(within(controls()).getByText('30 of 30')).toBeDefined();
    expect(within(controls()).queryByRole('button', { name: 'Add a control' })).toBeNull();
    await user.click(within(controls()).getByRole('button', { name: 'Remove Control 30' }));
    expect(document.activeElement).toBe(
      within(controls()).getByRole('button', { name: 'Add a control' }),
    );
  });

  it('says which part of a half-filled row is missing, on that box, and sends nothing', async () => {
    const user = renderTab();
    await screen.findByRole('form', { name: 'Content' });
    await user.clear(box('Control 1 action'));
    await user.clear(box('Control 2 key'));
    await user.click(within(controls()).getByRole('button', { name: 'Add a control' }));
    await user.type(box('Control 3 key'), 'x'.repeat(41));
    await user.type(box('Control 3 action'), 'Fly');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));

    const message = await within(controls()).findByText('Say what the key does.');
    expect(box('Control 1 action').getAttribute('aria-invalid')).toBe('true');
    expect(box('Control 1 action').getAttribute('aria-describedby')).toBe(message.id);
    expect(box('Control 1 key').getAttribute('aria-invalid')).toBeNull();
    expect(within(controls()).getByText('Enter the key, such as Space.')).toBeDefined();
    expect(box('Control 2 key').getAttribute('aria-invalid')).toBe('true');
    expect(within(controls()).getByText('Use at most 40 characters.')).toBeDefined();
    expect(box('Control 3 key').getAttribute('aria-invalid')).toBe('true');
    expect(api.updateGame).not.toHaveBeenCalled();
  });

  it('names the controls in the stale dialog, and saves from the latest version after the reload', async () => {
    api.updateGame.mockRejectedValueOnce(apiError(409, 'STALE_UPDATE'));
    const user = renderTab();
    await screen.findByRole('form', { name: 'Content' });
    await user.type(box('Control 1 action'), ' high');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    expect(within(dialog).getByText('Controls:')).toBeDefined();
    expect(within(dialog).getByText('Space: Jump high, Arrows: Move')).toBeDefined();

    api.getGame.mockResolvedValue({
      ...GAME,
      controls: [{ key: 'W', action: 'Climb' }],
      updatedAt: '2026-12-01T12:00:00.000Z',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(rows()).toEqual(['W: Climb']);
    });
    await user.type(box('Control 1 action'), ' up');
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateGame).toHaveBeenCalledTimes(2);
    });
    expect(lastBody()).toMatchObject({
      controls: [{ key: 'W', action: 'Climb up' }],
      updatedAt: '2026-12-01T12:00:00.000Z',
    });
  });

  it('shows the content read only without games.edit', async () => {
    renderTab(['games.view']);
    await screen.findByRole('form', { name: 'Content' });
    expect(box('How to play').readOnly).toBe(true);
    const list = within(controls()).getByRole('list', { name: 'Controls' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(['SpaceJump', 'ArrowsMove']);
    expect(within(controls()).queryByRole('textbox')).toBeNull();
    expect(within(controls()).queryByRole('button')).toBeNull();
    expect(within(form()).queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('saves content that the viewer shows as the website will', async () => {
    const user = renderTab();
    await screen.findByRole('form', { name: 'Content' });
    await user.clear(box('Tips and tricks'));
    await user.click(box('Tips and tricks'));
    await user.paste(
      '<p>Hold <strong>Shift</strong> to run.</p><script>alert(1)</script><ol><li>Collect keys</li></ol>',
    );
    await user.click(within(form()).getByRole('button', { name: 'Save' }));
    await screen.findByText('Game saved');

    render(
      <PanelConfigProvider config={{ mediaBaseUrl: 'https://media.zappyo.test', webOrigin: '' }}>
        <RichTextViewer html={lastBody().tipsHtml ?? ''} />
      </PanelConfigProvider>,
      { container: document.body.appendChild(document.createElement('section')) },
    );
    const viewer = await screen.findByText('Shift');
    expect(viewer.tagName).toBe('STRONG');
    expect(screen.getByText('Collect keys').tagName).toBe('LI');
    expect(document.querySelector('section script')).toBeNull();
  });

  it('shows the game’s FAQs with faqs.manage or games.edit, editable even when the form is read only', async () => {
    renderTab(['games.view', 'faqs.manage']);
    await screen.findByRole('form', { name: 'Content' });
    // A Content Manager: the form is read only, the FAQs are not.
    expect(within(form()).queryByRole('button', { name: 'Save' })).toBeNull();
    const faqs = await screen.findByRole('region', { name: 'FAQs' });
    expect(
      await within(faqs).findByRole('region', { name: 'Pixel Racer questions' }),
    ).toBeDefined();
    expect(within(faqs).getByRole('button', { name: 'Add an FAQ group' })).toBeDefined();
    expect(within(faqs).getByRole('button', { name: 'Add a question' })).toBeDefined();
    expect(faqsApi.listFaqGroups.mock.lastCall?.[0]).toHaveProperty('gameId', GAME_ID);
  });

  it('leaves the FAQs out without faqs.manage or games.edit', async () => {
    renderTab(['games.view']);
    await screen.findByRole('form', { name: 'Content' });
    expect(screen.queryByRole('region', { name: 'FAQs' })).toBeNull();
    expect(faqsApi.listFaqGroups).not.toHaveBeenCalled();
  });
});
