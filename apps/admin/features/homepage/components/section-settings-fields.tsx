'use client';

import {
  HOMEPAGE_SECTION_MAX_GAMES,
  HOMEPAGE_SECTION_SETTINGS,
  type HomepageSectionType,
} from '@zappyo/validation';
import { useState, type ComponentProps, type JSX } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import { z } from 'zod';

import { Field, Input } from '@zappyo/ui';

import { NumberField, RadioField, SelectField, TextareaField, TextField } from '@/components/form';
import { useField } from '@/components/form/use-field';
import { categoryPathOptions } from '@/components/pickers/catalogue';
import {
  useCategoryTreeChoices,
  usePublishedCollections,
} from '@/components/pickers/catalogue.queries';
import { RichTextField } from '@/components/rich-text';
import { useCan } from '@/hooks/use-can';

import { settingNames, type SectionFormValues } from '../lib/section-types';

/*
 * The settings fields of one section type (P3-AD-03). Which fields show comes from the type's schema in
 * `HOMEPAGE_SECTION_SETTINGS`; this file only words them. A setting this file does not know keeps its
 * value and is sent back unchanged.
 */

type SettingName = `settings.${string}`;

const JsonSchemaShape = z.object({
  properties: z.record(z.string(), z.looseObject({ maximum: z.number().optional() })),
});

/** The largest number a setting's schema allows, for the field's `max` and its hint. */
function maximumOf(type: HomepageSectionType, name: string): number | undefined {
  const shape = JsonSchemaShape.safeParse(
    z.toJSONSchema(HOMEPAGE_SECTION_SETTINGS[type], { unrepresentable: 'any' }),
  );
  return shape.success ? shape.data.properties[name]?.maximum : undefined;
}

/** "Trending" counts games; "Popular categories" counts categories. */
function limitLabel(type: HomepageSectionType): string {
  if (type === 'CATEGORIES') {
    return 'How many categories';
  }
  if (type === 'RECENTLY_PLAYED' || type === 'FAVORITES') {
    return 'Most games shown';
  }
  return 'How many games';
}

/** A list of whole numbers typed as "1, 12". */
/** Whole numbers typed as "1, 12"; the text stays as typed while the value follows it. */
function PositionInput({
  id,
  value,
  onChange,
  inputProps,
}: {
  id: string;
  value: unknown;
  onChange: (numbers: number[]) => void;
  inputProps: Omit<ComponentProps<typeof Input>, 'id' | 'value' | 'onChange'>;
}): JSX.Element {
  const [text, setText] = useState(Array.isArray(value) ? value.join(', ') : '');
  return (
    <Input
      id={id}
      value={text}
      inputMode="numeric"
      className="tabular-nums"
      {...inputProps}
      onChange={(event) => {
        setText(event.target.value);
        onChange(
          event.target.value
            .split(',')
            .map((part) => part.trim())
            .filter((part) => part !== '')
            .map(Number),
        );
      }}
    />
  );
}

/** A list of whole numbers, such as the places of the large tiles. */
function PositionListField({
  name,
  label,
  hint,
}: {
  name: SettingName;
  label: string;
  hint: string;
}): JSX.Element {
  const { control } = useFormContext<SectionFormValues>();
  const { id, messageProps, ariaProps } = useField<SectionFormValues>(name, hint);
  return (
    <Field htmlFor={id} label={label} {...messageProps}>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <PositionInput
            id={id}
            value={field.value}
            onChange={field.onChange}
            inputProps={{ ...ariaProps, ref: field.ref, onBlur: field.onBlur }}
          />
        )}
      />
    </Field>
  );
}

/** The category of a category row: every category by its path. */
function CategoryRowField({ name }: { name: SettingName }): JSX.Element {
  const tree = useCategoryTreeChoices();
  return (
    <SelectField<SectionFormValues>
      name={name}
      label="Category"
      required
      emptyLabel={tree.isPending ? 'Loading the categories…' : 'Choose a category'}
      options={categoryPathOptions(tree.data ?? [])}
      hint={
        tree.isError
          ? 'The categories could not be loaded. Close and open this form again.'
          : undefined
      }
    />
  );
}

/** The collection of a collection row: the published collections, which needs `collections.manage`. */
function CollectionRowField({ name }: { name: SettingName }): JSX.Element {
  const canRead = useCan('collections.manage');
  const collections = usePublishedCollections(canRead);
  const { getValues } = useFormContext<SectionFormValues>();
  const chosen: unknown = getValues(name);
  const options = (collections.data?.data ?? []).map((collection) => ({
    value: collection.id,
    label: collection.title,
  }));
  // A collection that is no longer published stays chosen, under a name that says so.
  if (typeof chosen === 'string' && chosen !== '' && collections.isSuccess) {
    if (!options.some((option) => option.value === chosen)) {
      options.unshift({ value: chosen, label: 'A collection that is not published' });
    }
  }
  let hint = 'Only published collections are listed.';
  if (!canRead) {
    hint =
      'Choosing a collection needs the “Manage collections” permission. Ask an admin who manages roles.';
  } else if (collections.isError) {
    hint = 'The collections could not be loaded. Close and open this form again.';
  }
  return (
    <SelectField<SectionFormValues>
      name={name}
      label="Collection"
      required
      readOnly={!canRead}
      emptyLabel={
        collections.isPending && canRead ? 'Loading the collections…' : 'Choose a collection'
      }
      options={options}
      hint={hint}
    />
  );
}

/** One setting's field, or nothing for a setting this panel does not word. */
function SettingField({
  type,
  setting,
}: {
  type: HomepageSectionType;
  setting: string;
}): JSX.Element | null {
  const name: SettingName = `settings.${setting}`;
  const max = maximumOf(type, setting);
  switch (setting) {
    case 'source':
      return (
        <RadioField<SectionFormValues>
          name={name}
          label="Where the games come from"
          options={[
            {
              value: 'AUTOMATIC',
              label: 'Automatic',
              hint: 'The section’s own rule picks the games.',
            },
            {
              value: 'MANUAL',
              label: 'Hand-picked',
              hint: 'The games you choose below, in your order.',
            },
          ]}
        />
      );
    case 'limit':
      return (
        <NumberField<SectionFormValues>
          name={name}
          label={limitLabel(type)}
          required
          min={1}
          max={max ?? HOMEPAGE_SECTION_MAX_GAMES}
          step={1}
          hint={`From 1 to ${String(max ?? HOMEPAGE_SECTION_MAX_GAMES)}.`}
        />
      );
    case 'label':
      return (
        <TextField<SectionFormValues>
          name={name}
          label="Line above the hero’s title"
          hint="For example “Game of the week”."
        />
      );
    case 'largeTilePositions':
      return (
        <PositionListField
          name={name}
          label="Large tiles"
          hint="The places shown as large tiles, separated by commas: 1 is the first game."
        />
      );
    case 'chipCount':
      return (
        <NumberField<SectionFormValues>
          name={name}
          label="Category chips beside the title"
          min={0}
          max={max ?? 12}
          step={1}
          hint="0 for none."
        />
      );
    case 'categoryId':
      return <CategoryRowField name={name} />;
    case 'collectionId':
      return <CollectionRowField name={name} />;
    case 'headline':
      return <TextField<SectionFormValues> name={name} label="Headline" required />;
    case 'heading':
      return <TextField<SectionFormValues> name={name} label="Heading" required />;
    case 'text':
      return <TextareaField<SectionFormValues> name={name} label="Text" rows={3} />;
    case 'linkUrl':
      return (
        <TextField<SectionFormValues>
          name={name}
          label="Link"
          required
          hint="A page of the site, such as /new-games, or an https address."
        />
      );
    case 'linkLabel':
      return <TextField<SectionFormValues> name={name} label="Link text" required />;
    case 'colorHue':
      return (
        <NumberField<SectionFormValues>
          name={name}
          label="Colour"
          min={0}
          max={359}
          step={1}
          hint="A hue from 0 to 359 (0 red, 120 green, 240 blue). Empty for the site’s accent colour."
        />
      );
    case 'bodyHtml':
      return <RichTextField<SectionFormValues> name={name} label="Text" />;
    case 'placementKey':
      return (
        <TextField<SectionFormValues>
          name={name}
          label="Ad placement"
          required
          hint="The placement’s key, such as home_leaderboard."
        />
      );
    default:
      return null;
  }
}

/** Every setting of the chosen type, in the schema's order. */
export function SectionSettingsFields({ type }: { type: HomepageSectionType }): JSX.Element {
  return (
    <>
      {settingNames(type).map((setting) => (
        <SettingField key={`${type}-${setting}`} type={type} setting={setting} />
      ))}
    </>
  );
}
