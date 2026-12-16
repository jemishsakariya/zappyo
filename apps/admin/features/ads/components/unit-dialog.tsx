'use client';

import {
  AD_PROVIDER_FORMATS,
  type AdFormat,
  type AdminAdPlacement,
  type AdminAdUnit,
} from '@zappyo/validation';
import { useEffect, useState, type JSX, type RefObject } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  conflictAsFieldError,
  SelectField,
  SwitchField,
  TextField,
  useAppForm,
} from '@/components/form';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useCreateAdUnit, useUpdateAdUnit } from '../api/ads.queries';
import { FORMAT_LABELS, providerName } from '../lib/ad-labels';
import {
  createUnitBodyOf,
  EMPTY_UNIT,
  formatOptions,
  placementOptions,
  UNIT_ID_RULES,
  UNIT_PROVIDER_OPTIONS,
  UnitFormSchema,
  unitValuesOf,
  updateUnitBodyOf,
  type UnitOutput,
  type UnitValues,
} from '../lib/unit-form';

const FIELD_LABELS = {
  provider: 'Provider',
  format: 'Kind of ad',
  name: 'Name',
  providerUnitId: 'Ad unit id',
  placementId: 'Placement it fills',
  isEnabled: 'On',
};

/**
 * The fields that follow the provider and the format: the formats the provider serves, its unit id
 * pattern, and the placements a display unit may fill. A choice that stops fitting is changed at once, so
 * an impossible pair is never on screen.
 */
function ProviderFields({
  isNew,
  placements,
  unitId,
}: {
  isNew: boolean;
  placements: readonly AdminAdPlacement[];
  unitId: string | null;
}): JSX.Element {
  const { control, getValues, setValue } = useFormContext<UnitValues>();
  const [provider, format] = useWatch({ control, name: ['provider', 'format'] });
  const supported: readonly AdFormat[] = AD_PROVIDER_FORMATS[provider];

  useEffect(() => {
    const first = supported[0];
    if (!supported.includes(getValues('format')) && first !== undefined) {
      setValue('format', first, { shouldDirty: true });
    }
  }, [supported, getValues, setValue]);

  useEffect(() => {
    if (format !== 'DISPLAY' && getValues('placementId') !== null) {
      setValue('placementId', null, { shouldDirty: true });
    }
  }, [format, getValues, setValue]);

  const rule = UNIT_ID_RULES[provider];
  const placementChoices = placementOptions(placements, provider, format, unitId);
  return (
    <>
      {isNew ? (
        <>
          <SelectField<UnitValues>
            name="provider"
            label="Provider"
            required
            options={UNIT_PROVIDER_OPTIONS}
          />
          <SelectField<UnitValues>
            name="format"
            label="Kind of ad"
            required
            options={formatOptions(provider)}
            hint="Only the kinds this provider serves."
          />
        </>
      ) : (
        <p className="text-body-sm">
          {providerName(provider)} · {FORMAT_LABELS[format]}
        </p>
      )}
      <TextField<UnitValues>
        name="providerUnitId"
        label={rule.label}
        required={rule.required}
        autoComplete="off"
        placeholder={rule.placeholder}
        hint={rule.hint}
      />
      {format === 'DISPLAY' ? (
        <SelectField<UnitValues>
          name="placementId"
          label="Placement it fills"
          emptyLabel="None yet"
          options={placementChoices}
          hint="Only placements no other unit fills, left empty or filled by this provider. A placement shows this unit when it is filled by this provider."
        />
      ) : (
        <p className="text-body-sm text-mute">
          In-game ads need no placement: the game asks for them at its natural breaks.
        </p>
      )}
    </>
  );
}

type UnitDialogProps = {
  unit: AdminAdUnit | null;
  placements: readonly AdminAdPlacement[];
  onClose: () => void;
  onStale: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** Adds an ad unit or changes one (P5-AD-04). The provider and the kind of ad are fixed once saved. */
export function UnitDialog({
  unit,
  placements,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: UnitDialogProps): JSX.Element {
  const isNew = unit === null;
  const form = useAppForm(UnitFormSchema, unit === null ? EMPTY_UNIT : unitValuesOf(unit));
  const [opened] = useState(unit);
  const create = useCreateAdUnit();
  const update = useUpdateAdUnit();

  async function save(values: UnitOutput): Promise<undefined> {
    try {
      if (opened === null) {
        await create.mutateAsync(createUnitBodyOf(values));
      } else {
        await update.mutateAsync({ unitId: opened.id, body: updateUnitBodyOf(values, opened) });
      }
    } catch (error) {
      // Someone linked another unit to the placement meanwhile (`409 PLACEMENT_HAS_UNIT`).
      throw conflictAsFieldError(error, 'placementId', 'PLACEMENT_HAS_UNIT');
    }
    onClose();
    return undefined;
  }

  function closeUnlessKept(): void {
    if (!form.formState.isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE)) {
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeUnlessKept();
        }
      }}
    >
      <DialogContent
        title={isNew ? 'New ad unit' : `Ad unit: ${unit.name}`}
        description="A provider’s id for one kind of ad. Zappyo writes the ad code from it; no snippet is pasted."
        onCloseAutoFocus={(event) => {
          const target =
            returnFocusTo.current?.isConnected === true
              ? returnFocusTo.current
              : fallbackFocusTo.current;
          if (target !== null) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <AppForm
          form={form}
          label={isNew ? 'New ad unit' : 'Ad unit'}
          onSave={save}
          saveLabel={isNew ? 'Add ad unit' : 'Save'}
          savedMessage={`${isNew ? 'Ad unit added' : 'Ad unit saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          onCancel={onClose}
          onReloadLatest={onStale}
        >
          <TextField<UnitValues>
            name="name"
            label="Name"
            required
            autoComplete="off"
            hint="For you: such as “Game page, below the player”."
          />
          <ProviderFields isNew={isNew} placements={placements} unitId={unit?.id ?? null} />
          <SwitchField<UnitValues> name="isEnabled" label="On" />
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
