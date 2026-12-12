/**
 * The shape of a list that is on its way: a few grey cards where the real ones will land.
 *
 * Used for a list screen's first load instead of `StateView`'s loading panel, which is a
 * 288px card with a badge and a heading saying the same thing twice. A skeleton keeps the
 * layout from jumping when the data arrives and reads as "almost there" rather than as a
 * state to act on. Errors and empty lists still go through `StateView`.
 *
 * **No numbers, ever** (doc 21 §7.1): the bars are bars, so nothing here can be read as a
 * zero amount. It is announced once, politely, through the visually hidden label, and the
 * bars themselves are hidden from assistive technology. The pulse stops under
 * `prefers-reduced-motion`, which `tokens.css` applies globally.
 */
export function ListSkeleton({ label, rows = 3 }: Readonly<{ label: string; rows?: number }>) {
  return (
    <div aria-busy="true" aria-live="polite" role="status">
      <span className="sr-only">{label}</span>
      <ul aria-hidden="true" className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, index) => (
          <li className="animate-pulse rounded-card border border-default p-4" key={index}>
            <div className="flex items-center justify-between gap-3">
              <div className="h-4 w-36 rounded-full bg-sunken" />
              <div className="h-6 w-20 rounded-full bg-sunken" />
            </div>
            <div className="mt-4 h-3 w-24 rounded-full bg-sunken" />
            <div className="mt-2 h-4 w-40 rounded-full bg-sunken" />
            <div className="mt-4 h-3 w-16 rounded-full bg-sunken" />
          </li>
        ))}
      </ul>
    </div>
  );
}
