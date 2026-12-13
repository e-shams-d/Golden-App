const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function normalizeDigits(value: string): string {
  return [...value]
    .map((character) => {
      const persianIndex = PERSIAN_DIGITS.indexOf(character);
      if (persianIndex >= 0) return String(persianIndex);
      const arabicIndex = ARABIC_DIGITS.indexOf(character);
      if (arabicIndex >= 0) return String(arabicIndex);
      return character;
    })
    .join("");
}

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

/** U+066C ARABIC THOUSANDS SEPARATOR and U+066B ARABIC DECIMAL SEPARATOR, as Persian prints them. */
const PERSIAN_THOUSANDS_SEPARATOR = "٬";
const PERSIAN_DECIMAL_SEPARATOR = "٫";

/**
 * A quantity a person reads, in Persian digits with its thousands grouped: «۱۲٬۵۰۰٬۰۰۰».
 *
 * **Text in, text out, and no arithmetic.** The value is grouped as a string of digits, so an
 * IRR amount past `Number.MAX_SAFE_INTEGER` keeps every digit (`MONEY_TIME_CONTRACT` rule 8),
 * and nothing here can convert IRR↔Toman. Doc 21 §4.4 asks a money field to "normalize digits
 * and separators", which only works if the separators a person sees are the ones they would
 * type; and an ungrouped ten-digit amount is the easiest way to misread a settlement by a
 * factor of ten.
 *
 * Anything that is not a plain integer or decimal (a sign, an exponent, a word) is passed to
 * `toPersianDigits` untouched rather than guessed at.
 */
export function toGroupedPersianDigits(value: string | number): string {
  const text = normalizeDigits(String(value).trim());
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(text);
  if (!match) return toPersianDigits(String(value));
  const [, whole = "", fraction] = match;
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, PERSIAN_THOUSANDS_SEPARATOR);
  const joined = fraction === undefined ? grouped : `${grouped}${PERSIAN_DECIMAL_SEPARATOR}${fraction}`;
  return toPersianDigits(joined);
}

// The separators the server's `normalize_iban` drops (`app/security/identifiers.py`):
// whitespace, `-().`, ZWNJ/ZWJ/LRM/RLM and the bidi embedding marks.
const IBAN_SEPARATORS = /[\s\-().\u200C-\u200F\u202A-\u202E]/gu;

/**
 * An IBAN as a bank's app expects it: `IR` and twenty-four Latin digits, nothing between.
 *
 * A beneficiary's `iban` is stored **as the trader typed it** (`iban` keeps what was typed;
 * `normalized_iban` is what the server compares), so it can arrive with Persian digits,
 * spaces or a pasted bidi mark. This folds it the way the server folds it, which changes no
 * character of the account, only how it is written. It does not validate: a value that is not
 * an IBAN comes back compacted, not corrected.
 */
export function compactIban(iban: string): string {
  return normalizeDigits(iban).replace(IBAN_SEPARATORS, "").toUpperCase();
}

/**
 * An IBAN in groups of four for reading, as doc 21 §4.6 asks ("use grouping for readability
 * without changing stored value"). Display only. Latin digits, because an IBAN is an
 * identifier a person matches against a bank, so a typed `۸۲` is shown as `82`.
 */
export function groupIbanForDisplay(iban: string): string {
  return compactIban(iban).replace(/(.{4})(?=.)/gu, "$1 ");
}
