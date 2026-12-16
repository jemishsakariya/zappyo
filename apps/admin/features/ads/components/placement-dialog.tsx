'use client';

import {
  CUSTOM_PLACEMENT_PAGE_TYPES,
  type AdminAdPlacement,
  type AdminAdProvider,
  type AdProviderKey,
} from '@zappyo/validation';
import { useState, type JSX, type RefObject } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import { Dialog, DialogContent } from '@zappyo/ui';

import {
  AppForm,
  conflictAsFieldError,
  FormSection,
  MultiSelectField,
  NumberField,
  SelectField,
  SwitchField,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useCreateAdPlacement, useUpdateAdPlacement } from '../api/ads.queries';
import { DEVICE_OPTIONS, pageTypeOptions, pageTypesText } from '../lib/ad-labels';
import {
  createPlacementBodyOf,
  EMPTY_PLACEMENT,
  fillerOptions,
  placementFormSchema,
  placementValuesOf,
  updatePlacementBodyOf,
  type PlacementOutput,
  type PlacementValues,
} from '../lib/placement-form';

import { PlacementDiagram } from './placement-diagram';

const FIELD_LABELS = {
  key: 'Key',
  name: 'Name',
  description: 'Description',
  pageTypes: 'Pages',
  devices: 'Devices',
  desktopWidth: 'Width on tablets and computers',
  desktopHeight: 'Height on tablets and computers',
  phoneWidth: 'Width on phones',
  phoneHeight: 'Height on phones',
  filledBy: 'Filled by',
  isEnabled: 'Shown on the website',
};

/** The hint under "Filled by": how the chosen provider fills the place. */
function FillerHint({ placement }: { placement: AdminAdPlacement | null }): JSX.Element | null {
  const { control } = useFormContext<PlacementValues>();
  const filledBy = useWatch({ control, name: 'filledBy' });
  if (filledBy === 'internal_promo') {
    return (
      <p className="text-meta text-mute">
        Our own promotions fill it with the running campaign of highest priority (Campaigns).
      </p>
    );
  }
  if (filledBy === 'adsense_display') {
    const unit = placement?.unit ?? null;
    return (
      <p className="text-meta text-mute">
        {unit === null
          ? 'AdSense fills it through an ad unit linked to it: add one in Ad units.'
          : `AdSense fills it through the ad unit ${unit.name} (${unit.providerUnitId}).`}
      </p>
    );
  }
  return null;
}

type PlacementDialogProps = {
  /** The placement to change, or `null` for a new homepage placement. */
  placement: AdminAdPlacement | null;
  providers: readonly AdminAdProvider[];
  onClose: () => void;
  /** After someone else changed the placement: the table loads again, and the dialog opens afresh. */
  onStale: () => Promise<void>;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/**
 * Adds a homepage placement or changes one (P5-AD-03): pages (only those it may show on), devices, the
 * reserved size on each, what fills it and whether it shows, beside a small drawing of where it sits.
 */
export function PlacementDialog({
  placement,
  providers,
  onClose,
  onStale,
  returnFocusTo,
  fallbackFocusTo,
}: PlacementDialogProps): JSX.Element {
  const isNew = placement === null;
  const savedFilledBy: AdProviderKey | null = placement?.filledBy ?? null;
  const enabledProviders = new Set(
    providers.filter((provider) => provider.isEnabled).map((provider) => provider.key),
  );
  const form = useAppForm(
    placementFormSchema({ isNew, enabledProviders, savedFilledBy }),
    placement === null ? EMPTY_PLACEMENT : placementValuesOf(placement),
  );
  // The version the dialog started from: a newer one saved by someone else makes the save stale.
  const [opened] = useState(placement);
  const create = useCreateAdPlacement();
  const update = useUpdateAdPlacement();
  const allowed = placement?.allowedPageTypes ?? CUSTOM_PLACEMENT_PAGE_TYPES;

  async function save(values: PlacementOutput): Promise<undefined> {
    if (opened === null) {
      // A key already in use (`409 ALREADY_EXISTS`) belongs on the key field.
      await create.mutateAsync(createPlacementBodyOf(values)).catch((error: unknown) => {
        throw conflictAsFieldError(error, 'key');
      });
    } else {
      await update.mutateAsync({
        placementId: opened.id,
        body: updatePlacementBodyOf(values, opened),
      });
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
        title={isNew ? 'New homepage placement' : `Placement: ${placement.name}`}
        description={
          isNew
            ? 'A place for an ad on the homepage. An ad section of the homepage shows it by its key.'
            : 'Where it may show, on which devices, how much room it keeps, and what fills it.'
        }
        className="max-w-200"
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
        <div className="flex flex-col gap-6 md:flex-row-reverse md:items-start">
          <PlacementDiagram
            placementKey={placement?.key ?? ''}
            description={placement?.description ?? ''}
          />
          <AppForm
            form={form}
            label={isNew ? 'New placement' : 'Placement'}
            onSave={save}
            saveLabel={isNew ? 'Add placement' : 'Save'}
            savedMessage={`${isNew ? 'Placement added' : 'Placement saved'}. ${WEBSITE_UPDATE_NOTE}`}
            fieldLabels={FIELD_LABELS}
            onCancel={onClose}
            onReloadLatest={onStale}
            className="min-w-0 flex-1"
          >
            {isNew ? (
              <TextField<PlacementValues>
                name="key"
                label="Key"
                required
                autoComplete="off"
                placeholder="home_banner_2"
                hint="The name an ad section of the homepage uses. It cannot change later."
              />
            ) : (
              <p className="text-body-sm">
                Key: <code className="font-mono">{placement.key}</code>
                {placement.isSystem ? ' · one of the website’s own placements' : null}
              </p>
            )}
            <TextField<PlacementValues> name="name" label="Name" required autoComplete="off" />
            <TextareaField<PlacementValues> name="description" label="Description" rows={2} />
            {isNew ? (
              <p className="text-body-sm">Pages: {pageTypesText(CUSTOM_PLACEMENT_PAGE_TYPES)}</p>
            ) : (
              <MultiSelectField<PlacementValues>
                name="pageTypes"
                label="Pages"
                required
                options={pageTypeOptions(allowed)}
                hint="Only the pages this place exists on can be chosen."
              />
            )}
            <MultiSelectField<PlacementValues>
              name="devices"
              label="Devices"
              required
              options={DEVICE_OPTIONS}
              hint="Phones are screens narrower than 640 pixels."
            />
            <FormSection
              title="Reserved room"
              description="The space kept for the ad, so the page does not jump when it loads."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField<PlacementValues>
                  name="desktopWidth"
                  label="Width on tablets and computers"
                  required
                  min={1}
                  max={2_000}
                  step={1}
                />
                <NumberField<PlacementValues>
                  name="desktopHeight"
                  label="Height on tablets and computers"
                  required
                  min={1}
                  max={2_000}
                  step={1}
                />
                <NumberField<PlacementValues>
                  name="phoneWidth"
                  label="Width on phones"
                  required
                  min={1}
                  max={2_000}
                  step={1}
                />
                <NumberField<PlacementValues>
                  name="phoneHeight"
                  label="Height on phones"
                  required
                  min={1}
                  max={2_000}
                  step={1}
                />
              </div>
            </FormSection>
            <div className="flex flex-col gap-1.5">
              <SelectField<PlacementValues>
                name="filledBy"
                label="Filled by"
                emptyLabel="Nothing yet"
                options={fillerOptions(providers, savedFilledBy)}
                hint="A provider that is off cannot be chosen."
              />
              <FillerHint placement={placement} />
            </div>
            <SwitchField<PlacementValues>
              name="isEnabled"
              label="Shown on the website"
              hint="While off, the place is left out of the page and nothing else moves."
            />
          </AppForm>
        </div>
      </DialogContent>
    </Dialog>
  );
}
