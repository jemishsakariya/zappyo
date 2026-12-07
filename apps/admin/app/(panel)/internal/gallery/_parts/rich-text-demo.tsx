'use client';

import { FormProvider, useForm, useWatch } from 'react-hook-form';
import type { JSX } from 'react';

import { RichTextField, RichTextViewer } from '@/components/rich-text';

type DemoValues = { description: string };

/*
 * The rich-text editor and the viewer (P2-AD-04). The editor is real: its image button lists the media
 * library through the API. The viewer below shows what the editor holds, cleaned as the panel cleans every
 * stored description; the HTML itself is shown as text, so a test can save it through the API.
 */
export function RichTextDemo(): JSX.Element {
  const form = useForm<DemoValues>({ defaultValues: { description: '' } });
  const description = useWatch({ control: form.control, name: 'description' });
  return (
    <div id="rich-text-demo" className="flex max-w-3xl flex-col gap-4">
      <FormProvider {...form}>
        <RichTextField<DemoValues>
          name="description"
          label="Sample description"
          hint="Headings, lists, links, images from the media library and tables."
          tables
        />
      </FormProvider>
      <section aria-labelledby="rich-text-demo-preview" className="flex flex-col gap-2">
        <h3 id="rich-text-demo-preview" className="text-body-sm font-semibold">
          Preview
        </h3>
        <RichTextViewer html={description} className="rounded-xl border border-line p-4" />
      </section>
      <details>
        <summary className="cursor-pointer text-meta text-mute">The HTML the form holds</summary>
        <pre
          data-testid="rich-text-value"
          className="mt-2 font-mono text-meta break-all whitespace-pre-wrap"
        >
          {description}
        </pre>
      </details>
    </div>
  );
}
