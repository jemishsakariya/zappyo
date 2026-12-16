import { errorId } from '@zappyo/ui';

/** `{ error }` only when there is one, for `Field`'s props that may not be `undefined`. */
export function fieldError(message: string | undefined): { error?: string } {
  return message === undefined ? {} : { error: message };
}

/** The accessibility props of an input with this id and maybe an error. */
export function inputErrorProps(
  id: string,
  message: string | undefined,
): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  return message === undefined ? {} : { 'aria-invalid': true, 'aria-describedby': errorId(id) };
}
