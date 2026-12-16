'use client';

import { AdsSwitchBodySchema, type AdsStatus } from '@zappyo/validation';
import { Power, PowerOff } from 'lucide-react';
import { useId, useState, type JSX } from 'react';

import { Button, Field, Textarea } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useSetAdsSwitch } from '../api/ads.queries';

/** The word an admin types before every ad goes off (kyp/adminpanel/conventions.md section 4, rule 3). */
export const ADS_OFF_CONFIRMATION = 'ADS OFF';

const ReasonSchema = AdsSwitchBodySchema.shape.reason;

/** The reason box inside the confirm dialog: required, kept in the audit log. */
function ReasonField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}): JSX.Element {
  const id = useId();
  return (
    <Field
      htmlFor={id}
      label="Reason (required)"
      hint="A few words for the other admins and the audit log, such as “Policy check by Google”."
    >
      <Textarea
        id={id}
        rows={2}
        value={value}
        maxLength={500}
        aria-required="true"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

/**
 * The emergency switch of the overview (P5-AD-01): turning every ad off needs the typed word and a reason;
 * turning ads back on asks too, with a reason. Gameplay is never touched: only ads go. Shown to admins with
 * `ads.manage` only (the overview hides it otherwise).
 */
export function EmergencySwitch({ status }: { status: AdsStatus }): JSX.Element {
  const setSwitch = useSetAdsSwitch();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const reasonOk = ReasonSchema.safeParse(reason).success;
  const turningOff = status.adsEnabled;

  function changeOpen(next: boolean): void {
    setOpen(next);
    if (!next) {
      setReason('');
    }
  }

  async function run(): Promise<void> {
    const saved = await setSwitch.mutateAsync({
      adsEnabled: !turningOff,
      reason: ReasonSchema.parse(reason),
    });
    toast.success(
      saved.adsEnabled
        ? `Ads are back on. ${WEBSITE_UPDATE_NOTE}`
        : `Every ad is off. ${WEBSITE_UPDATE_NOTE}`,
    );
  }

  return (
    <section
      aria-labelledby="emergency-switch-title"
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-5"
    >
      <h2 id="emergency-switch-title" className="text-title-small">
        Emergency switch
      </h2>
      <p className="text-body-sm text-mute">
        {turningOff
          ? 'Removes every ad from the website within seconds: provider ads, our own promotions and in-game ads. Games keep working.'
          : 'Every ad is off. Turning ads back on brings back what the providers, placements and campaigns allow.'}
      </p>
      <div>
        <ConfirmDialog
          open={open}
          onOpenChange={changeOpen}
          title={turningOff ? 'Turn all ads off?' : 'Turn ads back on?'}
          description={
            turningOff
              ? 'Every ad disappears from the website within seconds, on every page and in every game. Games keep working. Ads stay off until someone turns them back on.'
              : 'Ads come back on the website within seconds, wherever the providers, placements and campaigns allow them.'
          }
          confirmLabel={turningOff ? 'Turn all ads off' : 'Turn ads back on'}
          tone={turningOff ? 'danger' : 'default'}
          {...(turningOff ? { typedConfirmation: ADS_OFF_CONFIRMATION } : {})}
          confirmDisabled={!reasonOk}
          onConfirm={run}
          trigger={
            <Button variant={turningOff ? 'danger' : 'solid'}>
              {turningOff ? <PowerOff aria-hidden="true" /> : <Power aria-hidden="true" />}
              {turningOff ? 'Turn all ads off' : 'Turn ads back on'}
            </Button>
          }
        >
          <ReasonField value={reason} onChange={setReason} />
        </ConfirmDialog>
      </div>
    </section>
  );
}
