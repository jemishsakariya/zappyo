'use client';

import { useId, useState, type JSX } from 'react';
import { z } from 'zod';

import {
  AppForm,
  CheckboxField,
  DateTimeField,
  FormSection,
  MultiSelectField,
  NumberField,
  SecretField,
  SelectField,
  SlugField,
  SwitchField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { ApiError } from '@/services/api-error';

const DemoGameSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(60, 'Keep the title to 60 characters.'),
  slug: z.string().trim().min(1, 'Enter an address.'),
  summary: z.string().max(300, 'Keep the summary to 300 characters.'),
  categoryId: z.string().nullable(),
  platforms: z.array(z.string()),
  maxPlayers: z.number().int().min(1, 'At least one player.').nullable(),
  publishAt: z.string().nullable(),
  apiKey: z.string(),
  isFeatured: z.boolean(),
  isAdsFree: z.boolean(),
});

type DemoGame = z.input<typeof DemoGameSchema>;

const START: DemoGame = {
  title: '',
  slug: '',
  summary: '',
  categoryId: null,
  platforms: [],
  maxPlayers: null,
  publishAt: null,
  apiKey: '',
  isFeatured: false,
  isAdsFree: false,
};

/** What "someone else" saved, for the stale-update demo. */
const THEIR_VERSION: DemoGame = { ...START, title: 'Car Racing', slug: 'car-racing' };

const ANSWERS = {
  saved: 'Saves',
  fieldError: 'Refuses the title',
  stale: 'Someone else saved first',
  failed: 'Fails',
} as const;

type Answer = keyof typeof ANSWERS;

function isAnswer(value: string): value is Answer {
  return Object.hasOwn(ANSWERS, value);
}

function pretendFailure(answer: Exclude<Answer, 'saved'>): ApiError {
  const requestId = 'req-gallery-form';
  if (answer === 'fieldError') {
    return new ApiError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Some fields need attention.',
      requestId,
      details: [{ path: 'body.title', message: 'A game with this title already exists.' }],
    });
  }
  if (answer === 'stale') {
    return new ApiError({
      status: 409,
      code: 'STALE_UPDATE',
      message: 'Someone else saved this first.',
      requestId,
    });
  }
  return new ApiError({
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong on our side. Please try again.',
    requestId,
  });
}

/** A make-believe game form with every field, and a choice of what the pretend server answers. */
export function FormDemo(): JSX.Element {
  const form = useAppForm(DemoGameSchema, START);
  const [answer, setAnswer] = useState<Answer>('saved');
  const answerId = useId();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <label htmlFor={answerId} className="text-meta text-mute">
          The pretend server
        </label>
        <select
          id={answerId}
          value={answer}
          onChange={(event) => {
            if (isAnswer(event.target.value)) {
              setAnswer(event.target.value);
            }
          }}
          className="h-9 rounded-sm border border-line bg-surf px-2 text-body text-ink"
        >
          {Object.entries(ANSWERS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <AppForm
        form={form}
        label="Sample game"
        saveLabel="Save game"
        savedMessage="Game saved"
        fieldLabels={{ title: 'Title', slug: 'Address', summary: 'Summary' }}
        onCancel={() => {
          form.reset(START);
        }}
        onReloadLatest={() => {
          form.reset(THEIR_VERSION);
        }}
        onSave={async () => {
          await new Promise((resolve) => setTimeout(resolve, 300));
          if (answer !== 'saved') {
            throw pretendFailure(answer);
          }
          return undefined;
        }}
      >
        <FormSection title="Basics" description="What players see first.">
          <TextField<DemoGame> name="title" label="Title" required />
          <SlugField<DemoGame> name="slug" label="Address" sourceName="title" prefix="/games/" />
          <TextareaField<DemoGame>
            name="summary"
            label="Summary"
            hint="One or two sentences for the game card."
            recommendedLength={160}
          />
        </FormSection>
        <FormSection title="Details">
          <SelectField<DemoGame>
            name="categoryId"
            label="Category"
            emptyLabel="Choose a category"
            options={[
              { value: 'racing', label: 'Racing' },
              { value: 'puzzle', label: 'Puzzle' },
            ]}
          />
          <MultiSelectField<DemoGame>
            name="platforms"
            label="Works on"
            options={[
              { value: 'desktop', label: 'Desktop' },
              { value: 'mobile', label: 'Mobile' },
            ]}
          />
          <NumberField<DemoGame> name="maxPlayers" label="Most players" min={1} />
          <DateTimeField<DemoGame> name="publishAt" label="Publish at" />
          <SecretField<DemoGame>
            name="apiKey"
            label="Partner key"
            hint="Never shown again after saving."
          />
          <SwitchField<DemoGame>
            name="isFeatured"
            label="Featured"
            hint="Shown on the home page."
          />
          <CheckboxField<DemoGame> name="isAdsFree" label="No ads in this game" />
        </FormSection>
      </AppForm>
    </div>
  );
}
