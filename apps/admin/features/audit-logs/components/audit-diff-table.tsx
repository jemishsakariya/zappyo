import type { JSX } from 'react';

import { diffRows, type AuditJson, type DiffCell } from '../lib/audit-diff';

function CellText({ cell }: { cell: DiffCell }): JSX.Element {
  if (cell.kind === 'missing') {
    return (
      <span className="text-mute">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Not set</span>
      </span>
    );
  }
  return <span className="break-words whitespace-pre-wrap">{cell.text}</span>;
}

/**
 * The before and after values of an entry, one row per field (P7-AD-06). A changed row says "Changed" in
 * words as well as with its colour; a secret row says only that the value changed, as the log never kept it.
 */
export function AuditDiffTable({
  before,
  after,
}: {
  before: AuditJson;
  after: AuditJson;
}): JSX.Element {
  const rows = diffRows(before, after);
  if (rows.length === 0) {
    return <p className="text-body-sm text-mute">This entry has no before or after values.</p>;
  }
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full border-collapse text-body-sm">
        <caption className="sr-only">Before and after</caption>
        <thead>
          <tr className="border-b border-line text-start text-mute">
            <th scope="col" className="py-1.5 pe-3 text-start font-normal">
              Field
            </th>
            <th scope="col" className="py-1.5 pe-3 text-start font-normal">
              Before
            </th>
            <th scope="col" className="py-1.5 text-start font-normal">
              After
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.field}
              className={
                row.kind === 'secret' || row.changed
                  ? 'border-b border-line bg-surf2 align-top'
                  : 'border-b border-line align-top'
              }
            >
              <th scope="row" className="py-1.5 pe-3 text-start font-semibold text-ink">
                {row.field}
                {row.kind === 'secret' || row.changed ? (
                  <span className="text-meta block font-normal text-acc">Changed</span>
                ) : null}
              </th>
              {row.kind === 'secret' ? (
                <td colSpan={2} className="py-1.5 text-mute">
                  Changed. Secret values are never kept in the log.
                </td>
              ) : (
                <>
                  <td className="py-1.5 pe-3 text-ink">
                    <CellText cell={row.before} />
                  </td>
                  <td className="py-1.5 text-ink">
                    <CellText cell={row.after} />
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
