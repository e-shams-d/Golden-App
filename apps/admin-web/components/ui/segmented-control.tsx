"use client";

/**
 * Two to five mutually exclusive options shown at once: a status filter, "awaiting / all".
 *
 * Radios under the hood, so arrow keys move between options and a screen reader announces
 * "2 of 4". The selected option is marked by more than a tint, with the `CHOICE` bundle
 * (`gold-ui` §6): an accent border at 4.1:1 against white plus accent text. The trader's
 * `SegmentedChoice` is the same control at touch size; this one is desktop density.
 */
export function SegmentedControl<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  disabled = false,
  hideLegend = false,
}: Readonly<{
  legend: string;
  name: string;
  options: readonly Readonly<{ value: T; label: string; count?: string }>[];
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
  hideLegend?: boolean;
}>) {
  return (
    <fieldset className="min-w-0" disabled={disabled}>
      <legend className={hideLegend ? "sr-only" : "mb-2 text-sm font-bold"}>{legend}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-control border border-default bg-subtle p-1">
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              className={`admin-press flex min-h-8 cursor-pointer items-center gap-2 rounded-control border px-3 text-sm font-bold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${
                checked
                  ? "border-accent bg-panel text-accent shadow-raised"
                  : "border-transparent text-muted hover:bg-panel hover:text-primary"
              }`}
              key={option.value}
            >
              <input
                checked={checked}
                className="sr-only"
                name={name}
                onChange={() => onChange(option.value)}
                type="radio"
                value={option.value}
              />
              {option.label}
              {option.count !== undefined ? (
                <span className="rounded-full bg-sunken px-2 text-xs tabular-nums">{option.count}</span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
