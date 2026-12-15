'use client';

import {
  AGE_CLASSIFICATIONS,
  CatalogueRefSchema,
  IdSchema,
  MAX_CATEGORIES_PER_GAME,
  MAX_TAGS_PER_GAME,
  UpdateGameBodySchema,
  type AdminGame,
  type AgeClassification,
  type UpdateGameBody,
} from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { z } from 'zod';

import {
  AppForm,
  CategoryField,
  CheckboxField,
  conflictAsFieldError,
  FormSection,
  SelectField,
  SlugField,
  TagField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { categoryPathOptions } from '@/components/pickers/catalogue';
import { useCategoryTreeChoices } from '@/components/pickers/catalogue.queries';
import { RichTextField } from '@/components/rich-text';
import { savedMessageFor } from '@/lib/public-site';

import { useFetchLatestGame, useUpdateGame } from '../api/games.queries';
import { useGameEditor } from './game-editor-shell';

const fields = UpdateGameBodySchema.shape;

/** '' (an empty box) means no value: the API takes `null`. */
function optional<Output>(schema: z.ZodType<Output, string | null>) {
  return z
    .string()
    .trim()
    .transform((text) => (text === '' ? null : text))
    .pipe(schema);
}

/** The chosen categories: their ids, and the primary one. */
const ChosenCategoriesSchema = z.object({
  ids: z.array(IdSchema).max(MAX_CATEGORIES_PER_GAME),
  primaryId: IdSchema.nullable(),
});

/**
 * The Basic tab's fields (kyp/adminpanel/screens.md, game editor). The categories are the chosen ids with
 * the primary among them; the tags are the chosen tags, so their names show without a lookup.
 */
export const GameBasicFormSchema = z.object({
  title: fields.title.unwrap(),
  slug: fields.slug.unwrap(),
  shortDescription: fields.shortDescription.unwrap(),
  longDescriptionHtml: fields.longDescriptionHtml.unwrap(),
  categories: ChosenCategoriesSchema.refine(
    ({ ids, primaryId }) => (primaryId === null ? ids.length === 0 : ids.includes(primaryId)),
    'Choose the primary category.',
  ),
  tags: z.array(CatalogueRefSchema).max(MAX_TAGS_PER_GAME),
  developerName: fields.developerName.unwrap(),
  developerWebsite: optional(fields.developerWebsite.unwrap()),
  publisher: fields.publisher.unwrap(),
  releasedAt: optional(fields.releasedAt.unwrap()),
  language: z.string().trim().pipe(fields.language.unwrap()),
  ageClassification: fields.ageClassification.unwrap(),
  licenseInfo: fields.licenseInfo.unwrap(),
  isLicenseConfirmed: z.boolean(),
});

type BasicValues = z.input<typeof GameBasicFormSchema>;
type BasicOutput = z.output<typeof GameBasicFormSchema>;

/** The names the stale-update dialog lists the admin's changes by. */
const FIELD_LABELS = {
  title: 'Title',
  slug: 'Slug',
  shortDescription: 'Short description',
  longDescriptionHtml: 'Long description',
  categories: 'Categories',
  tags: 'Tags',
  developerName: 'Developer',
  developerWebsite: "Developer's website",
  publisher: 'Publisher',
  releasedAt: 'Release date',
  language: 'Language',
  ageClassification: 'Age classification',
  licenseInfo: 'Licensing information',
  isLicenseConfirmed: 'Distribution rights confirmed',
};

const AGE_LABELS: Record<AgeClassification, string> = {
  ALL_AGES: 'All ages',
  CHILD_DIRECTED: 'Made for children',
  TEEN: 'Teen',
  MATURE: 'Mature',
};

const AGE_OPTIONS = AGE_CLASSIFICATIONS.map((value) => ({ value, label: AGE_LABELS[value] }));

/** The form's values for a game as the API gives it. */
export function basicValuesOf(game: AdminGame): BasicValues {
  return {
    title: game.title,
    slug: game.slug,
    shortDescription: game.shortDescription,
    longDescriptionHtml: game.longDescriptionHtml,
    categories: {
      ids: game.categories.map((category) => category.id),
      primaryId: game.primaryCategoryId,
    },
    tags: game.tags,
    developerName: game.developerName,
    developerWebsite: game.developerWebsite ?? '',
    publisher: game.publisher,
    releasedAt: game.releasedAt ?? '',
    language: game.language,
    ageClassification: game.ageClassification,
    licenseInfo: game.licenseInfo,
    isLicenseConfirmed: game.isLicenseConfirmed,
  };
}

/** The save body: every field of the tab, the categories and tags as ids. */
export function basicBody(values: BasicOutput, updatedAt: string): UpdateGameBody {
  return {
    title: values.title,
    slug: values.slug,
    shortDescription: values.shortDescription,
    longDescriptionHtml: values.longDescriptionHtml,
    categoryIds: values.categories.ids,
    primaryCategoryId: values.categories.primaryId,
    tagIds: values.tags.map((tag) => tag.id),
    developerName: values.developerName,
    developerWebsite: values.developerWebsite,
    publisher: values.publisher,
    releasedAt: values.releasedAt,
    language: values.language,
    ageClassification: values.ageClassification,
    licenseInfo: values.licenseInfo,
    isLicenseConfirmed: values.isLicenseConfirmed,
    updatedAt,
  };
}

/** The chosen categories for the stale-update dialog: "Racing / Karts (primary), Puzzle". */
export function categoriesText(value: unknown, names: ReadonlyMap<string, string>): string {
  const choice = ChosenCategoriesSchema.safeParse(value);
  if (!choice.success || choice.data.ids.length === 0) {
    return '(empty)';
  }
  return choice.data.ids
    .map((id) => {
      const name = names.get(id) ?? 'A category that no longer exists';
      return id === choice.data.primaryId ? `${name} (primary)` : name;
    })
    .join(', ');
}

type GameBasicFormProps = {
  game: AdminGame;
  /** False without `games.edit` or for a game in the bin: the fields show read only, with no Save. */
  canEdit: boolean;
};

/**
 * The game editor's Basic tab (P2-AD-12): names, descriptions, catalogue, developer and licensing. A slug
 * another game uses shows on the slug field; a save made from an older version opens the stale dialog.
 */
export function GameBasicForm({ game, canEdit }: GameBasicFormProps): JSX.Element {
  const form = useAppForm(GameBasicFormSchema, basicValuesOf(game));
  // The version this form started from: a newer one saved by someone else makes the save stale.
  const [updatedAt, setUpdatedAt] = useState(game.updatedAt);
  const update = useUpdateGame();
  const fetchLatest = useFetchLatestGame();
  const readOnly = !canEdit;
  const tree = useCategoryTreeChoices();
  const categoryNames = new Map([
    ...game.categories.map((category) => [category.id, category.name] as const),
    ...categoryPathOptions(tree.data ?? []).map((option) => [option.value, option.label] as const),
  ]);

  async function save(values: BasicOutput): Promise<BasicValues> {
    const saved = await update
      .mutateAsync({ gameId: game.id, body: basicBody(values, updatedAt) })
      .catch((error: unknown) => {
        throw conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
      });
    setUpdatedAt(saved.updatedAt);
    return basicValuesOf(saved);
  }

  return (
    <AppForm
      form={form}
      label="Basic"
      onSave={save}
      saveLabel="Save"
      savedMessage={savedMessageFor('Game saved', game.status === 'PUBLISHED')}
      fieldLabels={FIELD_LABELS}
      valueText={(name, value) =>
        name === 'categories' ? categoriesText(value, categoryNames) : undefined
      }
      readOnly={readOnly}
      onReloadLatest={async () => {
        const latest = await fetchLatest(game.id);
        setUpdatedAt(latest.updatedAt);
        form.reset(basicValuesOf(latest));
      }}
    >
      <FormSection title="Title and address">
        <TextField<BasicValues>
          name="title"
          label="Title"
          required
          readOnly={readOnly}
          autoComplete="off"
        />
        <SlugField<BasicValues>
          name="slug"
          label="Slug"
          required
          readOnly={readOnly}
          sourceName="title"
          prefix="/games/"
          hint="The end of the game's address on the website."
          isPublished={game.status === 'PUBLISHED'}
        />
      </FormSection>
      <FormSection
        title="Descriptions"
        description="The short description shows on game cards; the long one on the game page."
      >
        <TextareaField<BasicValues>
          name="shortDescription"
          label="Short description"
          readOnly={readOnly}
          rows={3}
          recommendedLength={160}
        />
        <RichTextField<BasicValues>
          name="longDescriptionHtml"
          label="Long description"
          readOnly={readOnly}
        />
      </FormSection>
      <FormSection
        title="Categories and tags"
        description="The primary category shows in the game page's trail and beside its title."
      >
        <CategoryField<BasicValues>
          name="categories"
          label="Categories"
          readOnly={readOnly}
          max={MAX_CATEGORIES_PER_GAME}
          known={game.categories}
        />
        <TagField<BasicValues>
          name="tags"
          label="Tags"
          readOnly={readOnly}
          max={MAX_TAGS_PER_GAME}
        />
      </FormSection>
      <FormSection title="Developer and release">
        <TextField<BasicValues>
          name="developerName"
          label="Developer"
          readOnly={readOnly}
          autoComplete="off"
        />
        <TextField<BasicValues>
          name="developerWebsite"
          label="Developer's website"
          type="url"
          readOnly={readOnly}
          hint="An https:// address."
        />
        <TextField<BasicValues>
          name="publisher"
          label="Publisher"
          readOnly={readOnly}
          autoComplete="off"
        />
        <TextField<BasicValues>
          name="releasedAt"
          label="Release date"
          type="date"
          readOnly={readOnly}
        />
        <TextField<BasicValues>
          name="language"
          label="Language"
          required
          readOnly={readOnly}
          hint="A language code, such as en or pt-BR."
        />
        <SelectField<BasicValues>
          name="ageClassification"
          label="Age classification"
          required
          readOnly={readOnly}
          hint="A game made for children only ever shows non-personalised ads."
          options={AGE_OPTIONS}
        />
      </FormSection>
      <FormSection title="Licensing">
        <TextareaField<BasicValues>
          name="licenseInfo"
          label="Licensing information"
          readOnly={readOnly}
          hint="Who owns the game and on what terms Zappyo shows it."
        />
        <CheckboxField<BasicValues>
          name="isLicenseConfirmed"
          label="We have the right to distribute this game"
          readOnly={readOnly}
          hint="Needed before the game can be published."
        />
      </FormSection>
    </AppForm>
  );
}

/** `/games/[gameId]/basic`: the form for the game the editor shell loaded. */
export function GameBasicTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  return <GameBasicForm key={game.id} game={game} canEdit={canEdit} />;
}
