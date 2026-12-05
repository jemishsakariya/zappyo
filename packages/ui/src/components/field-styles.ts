/**
 * The shared look of Input, Textarea and Select (ui-ux-design-system.md 7.3): raised surface, radius 12,
 * no visible border at rest (a transparent one keeps the size the same), a danger border when invalid.
 */
export const FIELD_CLASSES =
  'w-full rounded-md border border-transparent bg-surf2 px-4 text-body text-ink placeholder:text-mute aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50';
