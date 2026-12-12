'use client';

import { CreateGameBodySchema, SlugSchema } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import type { z } from 'zod';

import { AppForm, RadioField, SlugField, TextField, useAppForm } from '@/components/form';
import { PageHeader } from '@/components/layout/page-header';
import { routes } from '@/lib/routes';
import { ApiError, isApiError } from '@/services/api-error';

import { findGameSlugs } from '../api/games.api';
import { useCreateGame } from '../api/games.queries';
import { INTEGRATION_METHOD_OPTIONS, landingTab, suggestSlug } from '../lib/new-game';

/** The create body, with the slug always filled in (it follows the title until edited). */
export const CreateGameFormSchema = CreateGameBodySchema.extend({ slug: SlugSchema });

type CreateGameValues = z.input<typeof CreateGameFormSchema>;
type CreateGameOutput = z.output<typeof CreateGameFormSchema>;

const FIELD_LABELS = { title: 'Title', slug: 'Slug', integrationMethod: 'How the game is added' };

const EMPTY: CreateGameValues = { title: '', slug: '', integrationMethod: 'ZIP_UPLOAD' };

/**
 * A taken slug, as an error on the slug field with a free slug to try. The suggestion comes from the games
 * whose slug holds this one; when they cannot be read, the error says only that the slug is taken.
 */
async function takenSlugError(error: ApiError, slug: string): Promise<ApiError> {
  const taken = await findGameSlugs(slug).catch(() => null);
  const message =
    taken === null ? error.message : `${error.message} Try "${suggestSlug(slug, taken)}".`;
  return new ApiError({
    status: error.status,
    code: 'VALIDATION_ERROR',
    message,
    requestId: error.requestId,
    details: [{ path: 'body.slug', message }],
  });
}

/**
 * `/games/new` (kyp/adminpanel/screens.md): the title, the slug and how the game is added. Creating it
 * makes a draft and opens the editor on its first task: Builds for a hosted game, Game configuration for
 * an external one.
 */
export function NewGameScreen(): JSX.Element {
  const router = useRouter();
  const form = useAppForm(CreateGameFormSchema, EMPTY);
  const create = useCreateGame();

  async function save(values: CreateGameOutput): Promise<undefined> {
    const game = await create.mutateAsync(values).catch(async (error: unknown) => {
      throw isApiError(error, 'SLUG_TAKEN') ? await takenSlugError(error, values.slug) : error;
    });
    router.push(routes.gameTab(game.id, landingTab(game.integrationMethod)));
    return undefined;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New game"
        description="Start with the name and how the game reaches us. Everything else is filled in on the game's tabs."
      />
      <AppForm
        form={form}
        label="New game"
        onSave={save}
        saveLabel="Create game"
        savedMessage="Game created"
        fieldLabels={FIELD_LABELS}
        onCancel={() => {
          router.push(routes.games());
        }}
      >
        <TextField<CreateGameValues> name="title" label="Title" required autoComplete="off" />
        <SlugField<CreateGameValues>
          name="slug"
          label="Slug"
          required
          sourceName="title"
          prefix="/games/"
          hint="The end of the game's address on the website."
        />
        <RadioField<CreateGameValues>
          name="integrationMethod"
          label="How the game is added"
          required
          options={INTEGRATION_METHOD_OPTIONS}
        />
      </AppForm>
    </div>
  );
}
