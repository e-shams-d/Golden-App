import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Every custom property the UI reads is declared in `tokens.css`.
 *
 * Nothing else checks a `var(--name)`. With no fallback and no declaration it is not a build
 * error, not a lint error and not a type error: the browser drops the declaration at
 * computed-value time, so a text colour inherits its parent's, a background goes transparent and
 * a border takes `currentColor`. The screen still renders and still reads, so nobody reports it.
 *
 * **It had already happened twice.** `packages/config/styles/tokens.css` records the first
 * time: the login form's error box read `--danger-50` and `--danger-500` before either existed,
 * and declaring them fixed it. Admin then shipped seven more names that were never declared —
 * `--muted`, `--danger-600`, `--surface-sunken`, `--accent`, `--on-accent`, `--warning-50` and
 * `--warning-600`, in 55 classes. The manual-crop workspace's "create crop" button had no
 * background, the bundle workspace never marked the current file or segment, and the bank
 * export's warning panels had no tint. Declaring a name fixes one screen; this file is what
 * stops the next one.
 *
 * **What it reads.** The source roots of both apps and of `@gold/ui`, and `tokens.css` itself,
 * so an alias such as `--muted: var(--ink-600)` must point at a name that exists. Test
 * directories are not read: their fixtures name undefined properties on purpose, this file's
 * included. A CSS comment is not a use. A comment in TypeScript is, because removing comments
 * safely needs a parser (`accept="image/*"` would open one for a regular expression), and a
 * comment that shows an undefined name is one somebody will copy.
 *
 * **Since phase 1** the screens name semantic classes such as `bg-danger-subtle`, and most `var()`
 * reads sit in the semantic layer of `tokens.css` itself. So the mistake this gate now catches
 * first is a mistyped primitive there: `--background-color-panel: var(--surfce)` would leave every
 * panel transparent.
 *
 * **Why it lives here.** It reads both apps, so it has to run where turbo never replays an old
 * result from its cache. This app's test task is such a place (`gates-are-not-replayed.test.ts`);
 * when this was written, `packages/config`'s was not, so beside `tokens.css` a change confined to
 * an app would have replayed the old green result.
 *
 * Covers: phase 0 of `docs/handoff/UI_DESIGN_SYSTEM_PLAN.md`.
 */

const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..", "..");
const TOKENS = "packages/config/styles/tokens.css";

/** Where UI source lives. `test`, `tests` and `public` are the directories deliberately left out. */
const ROOTS = [
  "apps/admin-web/app",
  "apps/admin-web/components",
  "apps/admin-web/src",
  "apps/trader-pwa/app",
  "apps/trader-pwa/components",
  "apps/trader-pwa/src",
  "packages/ui/src",
];

const EXTENSIONS = [".ts", ".tsx", ".css"];

type Use = Readonly<{ file: string; line: number; name: string }>;

function sources(directory: string): readonly string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      found.push(...sources(path));
    } else if (EXTENSIONS.some((extension) => entry.endsWith(extension))) {
      found.push(path);
    }
  }
  return found;
}

/** A repository-relative path with forward slashes, the way the messages below print it. */
function display(path: string): string {
  return relative(REPOSITORY_ROOT, path).split(sep).join("/");
}

/** CSS with its comments blanked to spaces, so offsets and line numbers still match the file. */
function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
}

/** The custom properties a stylesheet declares: every `--name:` outside a comment. */
function declaredIn(css: string): ReadonlySet<string> {
  const names = new Set<string>();
  for (const match of withoutComments(css).matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) {
    if (match[1]) names.add(match[1]);
  }
  return names;
}

/** Every `var(--name` in a file, with its line. */
function usesIn(source: string, file: string): readonly Use[] {
  const text = file.endsWith(".css") ? withoutComments(source) : source;
  const uses: Use[] = [];
  for (const match of text.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
    if (!match[1]) continue;
    const line = text.slice(0, match.index ?? 0).split("\n").length;
    uses.push({ file, line, name: match[1] });
  }
  return uses;
}

const files = [
  join(REPOSITORY_ROOT, TOKENS),
  ...ROOTS.flatMap((root) => sources(join(REPOSITORY_ROOT, root))),
];
const read = files.map(display);
const declared = declaredIn(readFileSync(join(REPOSITORY_ROOT, TOKENS), "utf8"));
const uses = files.flatMap((path) => usesIn(readFileSync(path, "utf8"), display(path)));

describe("every custom property the UI reads is declared", () => {
  it("reads the token file, both stylesheets and the screens that use them", () => {
    // Guard the guard: a wrong root or a pattern that matched nothing would leave the check below
    // passing over nothing, and that failure looks exactly like success. Named files rather than
    // a count, so a root that quietly stopped being read is named too.
    // Not `--danger-50`: deleting it is this gate's negative control, and that must be caught by
    // the check below, not by this guard.
    for (const name of ["--surface", "--ink-600", "--border", "--gold-700", "--font-sans"]) {
      expect([...declared], `${TOKENS} should declare ${name}`).toContain(name);
    }
    for (const file of [
      TOKENS,
      "apps/admin-web/app/globals.css",
      "apps/trader-pwa/app/globals.css",
      "apps/admin-web/components/page-preview.tsx",
      "apps/admin-web/src/bundles.ts",
      "apps/trader-pwa/components/entry-panel.tsx",
      "packages/ui/src/login-form.tsx",
    ]) {
      expect(read, `${file} should be among the files read`).toContain(file);
    }
    expect(read.filter((file) => /\/(test|tests|public)\//.test(file))).toEqual([]);
    // The subject of this gate's negative control. It was the login form's use until phase 1
    // turned that into `bg-danger-subtle`; the semantic layer is where the name is read now.
    expect(
      uses.some((use) => use.file === TOKENS && use.name === "--danger-50"),
      "the semantic layer's `--danger-50`, behind `bg-danger-subtle`, should be among the uses found",
    ).toBe(true);
  });

  it("recognises a declaration and a use, and skips a CSS comment", () => {
    const css = [
      ":root {",
      "  --a: 1px;",
      "  /* --ghost: 2px; var(--ghost) */",
      "  --b: var(--a);",
      "}",
    ].join("\n");
    expect([...declaredIn(css)]).toEqual(["--a", "--b"]);
    expect(usesIn(css, "fixture.css")).toEqual([{ file: "fixture.css", line: 4, name: "--a" }]);

    const tsx = '<p className="bg-[var(--surface)] text-[var( --x )]">{/* var(--y) */}</p>';
    expect(usesIn(tsx, "fixture.tsx").map((use) => use.name)).toEqual(["--surface", "--x", "--y"]);
  });

  it("finds no name that tokens.css does not declare", () => {
    const undeclared = uses
      .filter((use) => !declared.has(use.name))
      .map((use) => `${use.file}:${use.line} reads ${use.name}`);
    expect(
      undeclared,
      "These custom properties are read and declared nowhere, so the browser drops every " +
        "declaration that uses them, without a word. Use the declared token for the role " +
        "(`.claude/skills/gold-ui/references/tokens.md` lists them), or declare the name in " +
        `${TOKENS}.`,
    ).toEqual([]);
  });
});
