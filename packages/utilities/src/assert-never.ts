/**
 * Mark a branch that must be impossible, such as the `default` of a `switch` over a union.
 *
 * TypeScript reports an error at compile time if a union member is not handled. If an unexpected value
 * still arrives at run time (for example from old data), this throws instead of silently doing nothing.
 */
export function assertNever(value: never, message = 'Unexpected value'): never {
  throw new Error(`${message}: ${JSON.stringify(value)}`);
}
