import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A number and its Persian unit never share a left-to-right box.
 *
 * `<dd dir="ltr">۱۲۰ تومان</dd>` looks careful and reads backwards. A left-to-right box lays its
 * runs out left to right in logical order, so the digits sit at the left and the unit at their
 * right — and a person reading right to left meets the unit first: "تومان ۱۲۰". `BidiText` is
 * the same box (`<bdi dir="ltr">`), so moving the pair into it changes nothing but the face.
 *
 * **Measured, not argued.** In Chromium, on a `dir="rtl"` page, `span`, `dd` and `bdi` with
 * `dir="ltr"` around a number and its unit all put the number to the unit's left. The two shapes
 * that read correctly both put it to the right: the pair left in the right-to-left flow, or only
 * the number isolated — `<BidiText>{n}</BidiText> {unit}`. Persian digits keep their own order
 * inside right-to-left text, which is why the plain flow is enough.
 *
 * Document 21 agrees: §4.1 (`21_UI_Design_System_and_Screen_Specification.md:399`) lists what
 * takes left-to-right isolation — IBAN, tracking number, UUID, hash, request id — and money is
 * not on it; §4.3's example (`:432`) writes the amount and its unit in the right-to-left line.
 *
 * Five of these shipped before this file existed: the trader's request list and request
 * detail, the gold list (card and table), the gold detail and the payment result. Both
 * applications are scanned, for the reason `no-money-arithmetic.test.ts` gives.
 *
 * Covers: document 21 §4.1 and §4.3, for amounts and weights shown with their unit.
 */

const APPS_ROOT = join(import.meta.dirname, "..", "..");
const SCANNED = [
  join(APPS_ROOT, "trader-pwa", "app"),
  join(APPS_ROOT, "trader-pwa", "components"),
  join(APPS_ROOT, "admin-web", "app"),
  join(APPS_ROOT, "admin-web", "components"),
];

/** A unit as the screens spell it: a message key, a label helper, or the word itself. */
const UNIT = /money\.unit\.|WeightUnitLabel\(|\bunitLabel\(|ریال|تومان|گرم|مثقال/;

/** A form field's value is typed rather than read as a sentence, so its direction is its own. */
const FIELDS = new Set(["input", "textarea", "select", "option"]);

type Box = Readonly<{ file: string; line: number; tag: string; content: string }>;

function sources(directory: string): readonly string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      found.push(...sources(path));
    } else if (entry.endsWith(".tsx")) {
      found.push(path);
    }
  }
  return found;
}

/**
 * Where an opening tag ends: the first `>` outside braces and quotes, so an attribute such as
 * `onClick={() => go()}` does not end it early. -1 when the source runs out first.
 */
function openingTagEnd(source: string, from: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let index = from; index < source.length; index += 1) {
    const character = source[index];
    if (quote !== null) {
      if (character === quote && source[index - 1] !== "\\") quote = null;
    } else if (character === '"' || character === "'" || character === "`") {
      quote = character;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
    } else if (character === ">" && depth === 0) {
      return index;
    }
  }
  return -1;
}

/** The index of the `</tag>` that closes the element whose children start at `from`. */
function closingTag(source: string, tag: string, from: number): number {
  const escaped = tag.replace(/[.]/g, "\\.");
  const pattern = new RegExp(`<(/?)${escaped}\\b`, "g");
  pattern.lastIndex = from;
  let depth = 1;
  for (let match = pattern.exec(source); match !== null; match = pattern.exec(source)) {
    if (match[1] === "/") {
      depth -= 1;
      if (depth === 0) return match.index;
    } else {
      const end = openingTagEnd(source, pattern.lastIndex);
      if (end !== -1 && source[end - 1] !== "/") depth += 1;
    }
  }
  return -1;
}

/** Every element whose own box is left-to-right: `dir="ltr"` on it, or `BidiText`. */
function leftToRightBoxes(source: string, file: string): readonly Box[] {
  const boxes: Box[] = [];
  const opening = /<([A-Za-z][\w.]*)/g;
  for (let match = opening.exec(source); match !== null; match = opening.exec(source)) {
    const tag = match[1] ?? "";
    const end = openingTagEnd(source, opening.lastIndex);
    if (end === -1) continue;
    const attributes = source.slice(opening.lastIndex, end);
    const isLeftToRight = tag === "BidiText" || /\bdir="ltr"/.test(attributes);
    if (!isLeftToRight || FIELDS.has(tag) || source[end - 1] === "/") continue;
    const close = closingTag(source, tag, end + 1);
    if (close === -1) continue;
    boxes.push({
      file,
      line: source.slice(0, match.index).split("\n").length,
      tag,
      // A comment inside the box is not something a person reads.
      content: source.slice(end + 1, close).replace(/\/\*[\s\S]*?\*\//g, ""),
    });
  }
  return boxes;
}

function holdsAUnit(box: Box): boolean {
  return UNIT.test(box.content);
}

const files = SCANNED.flatMap(sources);
const boxes = files.flatMap((file) =>
  leftToRightBoxes(readFileSync(file, "utf8"), relative(APPS_ROOT, file)),
);

describe("amounts read right to left", () => {
  it("scans the screens and finds their left-to-right boxes", () => {
    // Guard the guard: a wrong path or a parser that matched nothing would make the sweep
    // below vacuous, and that failure looks exactly like success.
    expect(files.length).toBeGreaterThan(40);
    expect(boxes.length).toBeGreaterThan(20);
    expect(boxes.some((box) => box.tag === "BidiText")).toBe(true);
    expect(boxes.some((box) => box.tag !== "BidiText")).toBe(true);
  });

  it("recognises the shape it forbids, and lets the correct ones through", () => {
    const flagged = (snippet: string) =>
      leftToRightBoxes(snippet, "fixture.tsx").filter(holdsAUnit).length > 0;

    expect(flagged('<dd className="x" dir="ltr">{toPersianDigits(a)} {t("money.unit.IRR")}</dd>')).toBe(true);
    expect(flagged("<BidiText>{toPersianDigits(w)} {goldWeightUnitLabel(u)}</BidiText>")).toBe(true);
    expect(flagged('<p dir="ltr" onClick={() => go()}><span>{n}</span> ریال</p>')).toBe(true);
    expect(flagged('<span dir="ltr">{n}{" "}{unitLabel(amount.unit)}</span>')).toBe(true);

    expect(flagged('<dd className="x">{toPersianDigits(a)} {t("money.unit.IRR")}</dd>')).toBe(false);
    expect(flagged("<td><BidiText>{n}</BidiText> {goldWeightUnitLabel(u)}</td>")).toBe(false);
    expect(flagged('<input dir="ltr" placeholder="ریال" />')).toBe(false);
    expect(flagged('<select dir="ltr"><option>{t("money.unit.TOMAN")}</option></select>')).toBe(false);
    expect(flagged('<dd dir="ltr">{iban}</dd>')).toBe(false);
  });

  it("never puts a number and its unit in the same left-to-right box", () => {
    const offenders = boxes
      .filter(holdsAUnit)
      .map((box) => `${box.file}:${box.line} <${box.tag}> holds a unit inside a left-to-right box`);
    expect(
      offenders,
      "Leave the pair in the right-to-left flow, or isolate only the number: " +
        "`<BidiText>{n}</BidiText> {unit}`. Inside the box the pair reads backwards.",
    ).toEqual([]);
  });
});
