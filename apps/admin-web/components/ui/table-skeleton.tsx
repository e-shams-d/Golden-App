/**
 * A table's first load: the shape of the rows that are coming, not a sentence saying they are.
 *
 * Only for the first load of a list. An error and an empty list still use `StateView`, which says
 * what happened and what to do; a skeleton has nothing to say about either. The bars are
 * `aria-hidden` and one status line carries the meaning for a screen reader. The pulse stops under
 * reduced motion through `tokens.css`'s global rule.
 */
export function TableSkeleton({
  label,
  columns = 4,
  rows = 5,
}: Readonly<{ label: string; columns?: number; rows?: number }>) {
  return (
    <div aria-busy="true" aria-live="polite" className="admin-surface overflow-hidden" role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        <div className="flex gap-6 border-b border-default bg-subtle px-4 py-3">
          {Array.from({ length: columns }, (_, column) => (
            <div className="h-3 flex-1 rounded-full bg-sunken" key={column} />
          ))}
        </div>
        {Array.from({ length: rows }, (_, row) => (
          <div className="flex animate-pulse gap-6 border-b border-default px-4 py-4 last:border-b-0" key={row}>
            {Array.from({ length: columns }, (_, column) => (
              <div
                className="h-4 flex-1 rounded-full bg-sunken"
                key={column}
                style={{ maxWidth: `${60 + ((row + column) % 3) * 15}%` }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The same idea for a detail page: a header and a grid of label/value pairs. */
export function PageSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <div aria-busy="true" aria-live="polite" className="admin-surface p-6" role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="animate-pulse">
        <div className="h-6 w-56 rounded-full bg-sunken" />
        <div className="mt-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index}>
              <div className="h-3 w-20 rounded-full bg-sunken" />
              <div className="mt-2 h-4 w-36 rounded-full bg-sunken" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
