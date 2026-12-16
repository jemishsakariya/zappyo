/*
 * The `Idempotency-Key` of a form that creates something (kyp/frontend/conventions.md section 4; decision
 * 0028 section 4). The API keeps the first answer to a key for a day and replays it to a repeat, so a
 * double click or a retry after a lost answer creates one row. A key belongs to the data it was made for:
 * the same data sent again keeps its key, changed data gets a new one. The bot-check token is left out,
 * because it is new on every try (the API leaves it out of its hash too).
 */

/** One send of a form: its key and the data it was made for. */
export type FormSendAttempt = {
  readonly key: string;
  /** The data as JSON, without `botCheckToken`. */
  readonly data: string;
};

/** A new random key (a UUID, which the API requires). */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/** The data a key is made for: the body as JSON, without the bot-check token. */
function dataOf(body: Readonly<Record<string, unknown>>): string {
  const fields = Object.entries(body)
    .filter(([name]) => name !== 'botCheckToken')
    .sort(([first], [second]) => first.localeCompare(second));
  return JSON.stringify(fields);
}

/**
 * The attempt for sending `body`: the previous attempt when the data is the same (a retry), else a new
 * key for the new data.
 */
export function attemptFor(
  previous: FormSendAttempt | null,
  body: Readonly<Record<string, unknown>>,
  makeKey: () => string = newIdempotencyKey,
): FormSendAttempt {
  const data = dataOf(body);
  if (previous !== null && previous.data === data) {
    return previous;
  }
  return { key: makeKey(), data };
}
