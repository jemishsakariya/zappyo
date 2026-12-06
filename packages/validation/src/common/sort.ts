/**
 * `?sort=title` or `?sort=-createdAt` (minus means descending, kyp/api-design.md section 6). Each list names
 * the fields it can sort by and validates with `z.enum(sortValues(FIELDS)).default(…)`; anything else is a
 * `400`.
 */

export type SortValue<Field extends string> = Field | `-${Field}`;

/** Every allowed `sort` value: each field, ascending and descending. */
export function sortValues<const Field extends string>(
  fields: readonly [Field, ...Field[]],
): [SortValue<Field>, ...SortValue<Field>[]] {
  const [first, ...rest] = fields;
  return [first, ...rest, ...fields.map((field) => `-${field}` as const)];
}

/** Split a sort value into its field and direction. `fields` is the list the schema was made from. */
export function parseSort<Field extends string>(
  sort: SortValue<Field>,
  fields: readonly Field[],
): { field: Field; direction: 'asc' | 'desc' } {
  const descending = sort.startsWith('-');
  const name = descending ? sort.slice(1) : sort;
  const field = fields.find((candidate) => candidate === name);
  if (field === undefined) {
    throw new Error(`"${sort}" is not one of the sortable fields.`);
  }
  return { field, direction: descending ? 'desc' : 'asc' };
}
