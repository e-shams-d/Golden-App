"use client";

import { normalizeDigits, t } from "@gold/localization";

/**
 * The search box at the top of a list. Pressing `/` anywhere on the page focuses it
 * (`KeyboardShortcuts`), and Escape inside it clears it.
 *
 * It filters the rows already on screen and sends nothing: the lists it sits on are returned whole
 * by the server, so narrowing them locally is exact and costs no request. What a Persian search
 * should not tell apart is folded on both sides (`fold`), so «۰۹۱۲» finds a phone number stored as
 * `0912` and «علي» typed on an Arabic layout finds «علی».
 */
export function SearchField({
  label,
  value,
  onChange,
  placeholder,
}: Readonly<{ label: string; value: string; onChange: (next: string) => void; placeholder?: string }>) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 sm:max-w-sm">
      <span className="sr-only">{label}</span>
      <span className="relative flex items-center">
        <input
          className="min-h-9 w-full rounded-control border border-default bg-panel py-2 ps-3 pe-10"
          data-page-search=""
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && value !== "") {
              event.preventDefault();
              onChange("");
            }
          }}
          placeholder={placeholder ?? label}
          type="search"
          value={value}
        />
        {/* Hidden once something is typed: the browser's own clear button takes that corner. */}
        {value === "" ? (
          <kbd
            aria-hidden="true"
            className="pointer-events-none absolute end-2 rounded-control border border-default bg-subtle px-1.5 font-mono text-xs text-muted"
            title={t("adminUi.shortcutSearch")}
          >
            /
          </kbd>
        ) : null}
      </span>
    </label>
  );
}

/**
 * What a search should not tell apart: Persian and Arabic-Indic digits (`normalizeDigits`), the
 * Arabic yeh and kaf an Arabic keyboard layout types for «ی» and «ک», the zero-width non-joiner
 * («درخواست‌ها» and «درخواستها» are one word), and letter case.
 */
export function fold(text: string): string {
  return normalizeDigits(text)
    .replace(/[\u064A\u0649]/gu, "\u06CC")
    .replace(/\u0643/gu, "\u06A9")
    .replace(/\u200C/gu, "")
    .toLowerCase();
}

/** Whether a row matches a query: every word must appear in one of the row's fields. */
export function matchesQuery(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const words = fold(query).trim().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fields
    .filter((field): field is string => typeof field === "string")
    .map(fold)
    .join(" ");
  return words.every((word) => haystack.includes(word));
}
