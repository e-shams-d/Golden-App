/**
 * Two or three mutually exclusive options shown side by side, one tap each.
 *
 * Doc 21 §4.4 draws the amount unit as `تومان | ریال` and asks that the person choose it
 * explicitly. A `<select>` hid the choice behind a second screen on a phone and showed only
 * the current value, so a trader typing an amount never saw the alternative they had not
 * picked. Both options stay visible here.
 *
 * Native radio inputs inside a `fieldset`, so the group has its name from the `legend`,
 * arrow keys move between options, and a screen reader announces "1 of 2". The input is
 * visually hidden, not removed; the label is the 44px target, and the focus ring follows the
 * input through `has-[:focus-visible]`.
 */
export function SegmentedChoice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  disabled = false,
}: Readonly<{
  legend: string;
  name: string;
  options: readonly Readonly<{ value: T; label: string }>[];
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
}>) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" disabled={disabled}>
      <legend className="mb-2 font-bold">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-control border border-default bg-subtle p-1">
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-control px-4 text-center font-bold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${
                // Both states carry a border, so choosing an option moves nothing by a pixel.
                checked ? "border border-accent bg-panel text-accent" : "border border-transparent text-muted"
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
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
