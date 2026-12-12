import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import tailwind from "@tailwindcss/postcss";
import postcss, { type Root, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

/**
 * Every semantic class paints exactly what the arbitrary class it replaced painted.
 *
 * Phase 1 of `docs/handoff/UI_DESIGN_SYSTEM_PLAN.md` replaced 728 classes, such as
 * `bg-[var(--surface)]` and `text-white`, with names such as `bg-panel` and `text-inverse`. The
 * names are declared in `@theme inline` in `packages/config/styles/tokens.css`. The promise was
 * that no pixel moved, and this file keeps it:
 *
 * - **Like for like.** Each pair below is compiled with the Tailwind the apps build with. Every
 *   declaration of both classes is followed through its `var()`s to a value, and the two must
 *   match. A token that is re-pointed, or a name mistyped in `@theme`, fails here and names the
 *   pair.
 * - **Nothing comes back.** No replaced class appears in UI source again.
 * - **A misuse paints nothing.** The names live in property-scoped namespaces
 *   (`--background-color-*`, `--text-color-*`, `--border-color-*` and `--outline-color-*`), so
 *   `text-panel` or `bg-muted` generates no CSS at all. Tailwind 4.3.3 behaves this way. An
 *   upgrade that changes it fails here, instead of quietly painting text with a background
 *   colour.
 * - **The moved variables are still emitted.** `--radius-*` and `--shadow-raised` moved from
 *   `:root` into `@theme`, and Tailwind emits a theme variable only where something reads it.
 *   Each app's stylesheet reads some of them directly, so every variable it reads must be
 *   declared in its compiled CSS.
 *
 * Four `text-[var(--danger-600)]` stay on purpose. That is a lighter red than `text-danger`, and
 * merging the two is a visible change that phase 3 owns.
 *
 * Covers: phase 1 of `docs/handoff/UI_DESIGN_SYSTEM_PLAN.md`.
 */

const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..", "..");
const ADMIN = join(REPOSITORY_ROOT, "apps", "admin-web");
const TRADER = join(REPOSITORY_ROOT, "apps", "trader-pwa");

/** The classes phase 1 replaced, and what replaced each. This table was the codemod's input. */
const PAIRS: ReadonlyArray<readonly [before: string, after: string]> = [
  ["bg-[var(--surface)]", "bg-panel"],
  ["bg-white", "bg-panel"],
  ["bg-[var(--surface-raised)]", "bg-raised"],
  ["bg-[var(--surface-subtle)]", "bg-subtle"],
  ["bg-[var(--surface-sunken)]", "bg-sunken"],
  ["bg-[var(--gold-50)]", "bg-accent-subtle"],
  ["bg-[var(--gold-700)]", "bg-accent"],
  ["bg-[var(--accent)]", "bg-accent"],
  ["bg-[var(--gold-500)]", "bg-highlight"],
  ["bg-[var(--ink-950)]", "bg-action"],
  ["bg-[var(--ink-800)]", "bg-action-hover"],
  ["bg-[var(--danger-50)]", "bg-danger-subtle"],
  ["bg-[var(--danger-700)]", "bg-danger"],
  ["bg-[var(--warning-50)]", "bg-warning-subtle"],
  ["text-[var(--ink-950)]", "text-primary"],
  ["text-[var(--ink-800)]", "text-secondary"],
  ["text-[var(--ink-600)]", "text-muted"],
  ["text-[var(--muted)]", "text-muted"],
  ["text-[var(--gold-700)]", "text-accent"],
  ["text-[var(--gold-100)]", "text-accent-inverse"],
  ["text-white", "text-inverse"],
  ["text-white/85", "text-inverse/85"],
  ["text-[var(--on-accent)]", "text-inverse"],
  ["text-[var(--danger-700)]", "text-danger"],
  ["text-[var(--success)]", "text-success"],
  ["text-[var(--warning)]", "text-warning"],
  ["border-[var(--border)]", "border-default"],
  ["border-[var(--ink-950)]", "border-strong"],
  ["border-[var(--gold-500)]", "border-accent"],
  ["border-[var(--gold-700)]", "border-accent-strong"],
  ["border-[var(--accent)]", "border-accent-strong"],
  ["border-[var(--danger-500)]", "border-danger"],
  ["border-[var(--danger-600)]", "border-danger"],
  ["border-[var(--success)]", "border-success"],
  ["border-[var(--warning)]", "border-warning"],
  ["border-[var(--warning-600)]", "border-warning"],
  ["border-[var(--focus)]", "border-focus"],
  ["outline-[var(--focus)]", "outline-focus"],
  ["p-[var(--space-page)]", "p-page"],
  ["px-[var(--space-page)]", "px-page"],
  ["shadow-[var(--shadow-raised)]", "shadow-raised"],
];

/** The same roots `tokens-are-defined.test.ts` reads. Tests are not read. */
const ROOTS = [
  "apps/admin-web/app",
  "apps/admin-web/components",
  "apps/admin-web/src",
  "apps/trader-pwa/app",
  "apps/trader-pwa/components",
  "apps/trader-pwa/src",
  "packages/ui/src",
];

function sources(): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory)) {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (path.endsWith(".ts") || path.endsWith(".tsx")) found.push(path);
    }
  };
  for (const root of ROOTS) walk(join(REPOSITORY_ROOT, root));
  return found.sort();
}

const display = (path: string): string => relative(REPOSITORY_ROOT, path).split(sep).join("/");

/**
 * Where a class is written, as `file:line`. A class is a run of characters between whitespace,
 * quotes and backticks, after any variant prefixes such as `hover:`. So `text-white` is found in
 * `"hover:text-white"` and not in `"text-white/85"`.
 */
function occurrences(className: string, files: readonly string[]): string[] {
  const hits: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/[^\s"'`]+/g)) {
      const token = match[0];
      if (token === className || token.endsWith(`:${className}`)) {
        const line = text.slice(0, match.index ?? 0).split("\n").length;
        hits.push(`${display(file)}:${line}`);
      }
    }
  }
  return hits;
}

async function compile(css: string, from: string, base: string): Promise<Root> {
  const result = await postcss([tailwind({ base })]).process(css, { from });
  return postcss.parse(result.css);
}

function inLayer(rule: Rule): boolean {
  let node: unknown = rule.parent;
  while (node && typeof node === "object") {
    const current = node as { type?: string; name?: string; parent?: unknown };
    if (current.type === "atrule" && current.name === "layer") return true;
    node = current.parent;
  }
  return false;
}

/** Custom properties as the cascade sees them: unlayered beats layered, `@property` gives defaults. */
function variables(root: Root): Map<string, string> {
  const layered = new Map<string, string>();
  const unlayered = new Map<string, string>();
  root.walkAtRules("property", (rule) => {
    let initial = "initial";
    rule.walkDecls("initial-value", (declaration) => {
      initial = declaration.value;
    });
    layered.set(rule.params.trim(), initial);
  });
  root.walkRules((rule) => {
    if (!/(^|,)\s*(:root|:host)\b/.test(rule.selector)) return;
    const target = inLayer(rule) ? layered : unlayered;
    rule.walkDecls((declaration) => {
      if (declaration.prop.startsWith("--")) target.set(declaration.prop, declaration.value);
    });
  });
  return new Map([...layered, ...unlayered]);
}

/** Follow every `var()` to a value. An unset variable with no fallback stays visibly unresolved. */
function resolve(value: string, scope: ReadonlyMap<string, string>, depth = 0): string {
  if (depth > 20) return "<cycle>";
  return value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
    (_whole, name: string, fallback: string | undefined) => {
      const own = scope.get(name);
      if (own !== undefined && own !== "initial") return resolve(own, scope, depth + 1);
      if (fallback !== undefined) return resolve(fallback.trim(), scope, depth + 1);
      return `<unset ${name}>`;
    },
  );
}

const normal = (value: string): string =>
  value
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/#([0-9a-f])([0-9a-f])([0-9a-f])\b/g, "#$1$1$2$2$3$3");

/** Each class's standard properties, every `var()` followed, its own custom properties first. */
function declarations(root: Root, scope: ReadonlyMap<string, string>): Map<string, Record<string, string>> {
  const found = new Map<string, Record<string, string>>();
  root.walkRules((rule) => {
    const match = /^\.((?:\\.|[^\s.:>+~,])+)$/.exec(rule.selector.trim());
    if (!match?.[1]) return;
    const name = match[1].replace(/\\(.)/g, "$1");
    const local = new Map(scope);
    rule.walkDecls((declaration) => {
      if (declaration.prop.startsWith("--")) local.set(declaration.prop, declaration.value);
    });
    const properties = found.get(name) ?? {};
    rule.walkDecls((declaration) => {
      if (!declaration.prop.startsWith("--")) {
        properties[declaration.prop] = normal(resolve(declaration.value, local));
      }
    });
    found.set(name, properties);
  });
  return found;
}

/** `--name: value;` lines of tokens.css, wherever they sit (`:root`, `@theme` or `@theme inline`). */
function tokenValues(): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of readFileSync(join(REPOSITORY_ROOT, "packages", "config", "styles", "tokens.css"), "utf8").split("\n")) {
    const trimmed = line.trim();
    const colon = trimmed.indexOf(":");
    if (trimmed.startsWith("--") && colon > 0 && trimmed.endsWith(";")) {
      values.set(trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1, -1).trim());
    }
  }
  return values;
}

const inlineSource = (classes: readonly string[]): string =>
  `@import "tailwindcss" source(none);\n@import "@gold/config/styles/tokens.css";\n@source inline("${classes.join(" ")}");\n`;

describe("the semantic classes", () => {
  it("are compared by a resolver that follows names and fallbacks the way the cascade does", () => {
    const scope = new Map([
      ["--a", "var(--b)"],
      ["--b", "#FFF"],
      ["--unset", "initial"],
    ]);
    expect(normal(resolve("var(--a)", scope))).toBe("#ffffff");
    expect(resolve("var(--unset, 1px)", scope)).toBe("1px");
    expect(resolve("var(--nowhere)", scope)).toBe("<unset --nowhere>");
    expect(resolve("0 1px var(--missing, rgb(1 2 3 / 9%))", scope)).toBe("0 1px rgb(1 2 3 / 9%)");
  });

  it("paint exactly what the classes they replaced painted", async () => {
    const classes = [...new Set(PAIRS.flat())];
    const root = await compile(inlineSource(classes), join(ADMIN, "app", "like-for-like.css"), ADMIN);
    const found = declarations(root, variables(root));
    // Two values that both failed to resolve would compare equal, so an unresolved one fails.
    const unresolved = (props: Record<string, string>): boolean =>
      Object.values(props).some((value) => value.includes("<unset") || value.includes("<cycle>"));
    const differing = PAIRS.filter(([before, after]) => {
      const a = found.get(before);
      const b = found.get(after);
      return (
        !a || !b || Object.keys(a).length === 0 || unresolved(a) || unresolved(b) || JSON.stringify(a) !== JSON.stringify(b)
      );
    }).map(
      ([before, after]) =>
        `${before} -> ${after}: ${JSON.stringify(found.get(before) ?? "no rule")} vs ${JSON.stringify(found.get(after) ?? "no rule")}`,
    );
    expect(
      differing,
      "a semantic class no longer paints what the class it replaced painted. Point its @theme entry in packages/config/styles/tokens.css back at the same primitive",
    ).toEqual([]);
  }, 30_000);

  it("generate nothing when they are used for another property", async () => {
    const misuses = ["text-panel", "bg-muted", "border-panel", "text-default", "bg-focus", "outline-panel"];
    const root = await compile(inlineSource(misuses), join(ADMIN, "app", "misuse.css"), ADMIN);
    expect([...declarations(root, variables(root)).keys()]).toEqual([]);
  }, 30_000);

  it("are not undone: no replaced class is written again", () => {
    const files = sources();
    // Guard the guard: the scan must read real sources and find a class that is there on purpose.
    expect(files.map(display)).toEqual(
      expect.arrayContaining([
        "apps/admin-web/components/correction-dialog.tsx",
        "apps/trader-pwa/app/page.tsx",
        "packages/ui/src/file-upload-panel.tsx",
      ]),
    );
    expect(occurrences("text-[var(--danger-600)]", files)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^apps\/admin-web\/components\/correction-dialog\.tsx:\d+$/)]),
    );

    const back = [...new Set(PAIRS.map(([before]) => before))].flatMap((before) =>
      occurrences(before, files).map((where) => `${where} writes ${before}; use ${PAIRS.find(([b]) => b === before)?.[1]}`),
    );
    expect(back, "a class that phase 1 replaced is back. Use its semantic name; references/tokens.md lists them").toEqual([]);
  });

  it("leave every variable that each app's stylesheet reads emitted, with the value tokens.css gives it", async () => {
    // Emitted is not enough. Delete `--radius-sm` from tokens.css and Tailwind still emits one:
    // its own default, 4px instead of 8px. So the compiled value must be the token file's.
    const tokens = tokenValues();
    for (const app of [ADMIN, TRADER]) {
      const file = join(app, "app", "globals.css");
      const text = readFileSync(file, "utf8");
      const reads = [...new Set([...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1] ?? ""))];
      if (app === TRADER) {
        // Guard: the trader stylesheet reads variables that live in @theme. Since the trader
        // moved to the owner's role radii, those are the ones it reads.
        expect(reads).toEqual(
          expect.arrayContaining(["--radius-control", "--radius-card", "--radius-sheet", "--shadow-raised"]),
        );
      }
      const emitted = variables(await compile(text, file, app));
      const wrong = reads.flatMap((name) => {
        const want = tokens.get(name);
        const got = emitted.get(name);
        if (want === undefined) return [`${display(file)} reads ${name}, which tokens.css does not declare`];
        if (got === undefined) return [`${display(file)} reads ${name}, which is not emitted`];
        return normal(got) === normal(want) ? [] : [`${display(file)} reads ${name}: emitted ${got}, tokens.css says ${want}`];
      });
      expect(wrong).toEqual([]);
    }
  }, 60_000);
});
