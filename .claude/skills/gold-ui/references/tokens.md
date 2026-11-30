# Tokens: what exists, what each one is for, and what is missing

This file was measured on `main` `2a22124` (2026-11-29). It scanned the 79 TSX files under `apps/*/app`, `apps/*/components` and `packages/ui/src`, plus both `globals.css` files. It was updated the same day, when phase 0 of the plan declared seven names and moved two current-item marks to gold; the counts below include that change. Refresh it when `packages/config/styles/tokens.css` changes.

The "role" column uses the semantic names from document 21 §3.2. A role is the job a token does on screen (page background, card surface, muted text), as opposed to its raw colour. The codebase has no semantic layer yet, so the column records which role each token actually plays in today's classes. Phase 1 of `docs/handoff/UI_DESIGN_SYSTEM_PLAN.md` turns these roles into real token names.

## Defined in `tokens.css`

"Class uses" counts `[var(--name)]` occurrences in `className` strings. "Also" lists other places a token is read.

| token | value | class uses | also | role it plays today |
|---|---|---:|---|---|
| `--surface-subtle` | `#f6f4ef` | 11 | `html` background in both `globals.css` | `surface.canvas` (the page) and `surface.subtle` |
| `--surface` | `#ffffff` | 69 | trader more-panel | `surface.panel` (cards, panels) |
| `--surface-raised` | `#fffdf8` | 24 | | a raised card; closest to `surface.elevated` |
| `--ink-950` | `#15130f` | 23 | `::selection` text, header links, `themeColor` (as hex) | `text.primary`, and the background of the dark primary action |
| `--ink-800` | `#2e2a22` | 3 | trader more-panel links | hover of the dark action; closest to `text.secondary` |
| `--ink-600` | `#5b5549` | 112 | trader bottom-navigation links | supporting and metadata text: `text.secondary` / `text.muted` |
| `--border` | `#d9d3c5` | 168 | trader more-panel | `border.default` |
| `--gold-50` | `#fff9e8` | 33 | current navigation item | gold tint for the selected or current item |
| `--gold-100` | `#f8edc5` | 1 | `::selection`, pressed navigation | gold tint, stronger |
| `--gold-500` | `#a97216` | 24 | | `accent.gold` for borders and highlights, and the border that marks a current item (4.1:1 on white) |
| `--gold-700` | `#70470b` | 41 | current navigation text | strong accent for text on a gold tint, and gold fills |
| `--focus` | `#0b63ce` | 5 | the global `:focus-visible` outline | `focus.ring` |
| `--success` | `#17663a` | 11 | | `state.success` |
| `--warning` | `#8b4a08` | 5 | | `state.warning` |
| `--danger` | `#9f2727` | 0 | | `state.danger`, the same value as `--danger-500` |
| `--danger-50` | `#fde2df` | 17 | | danger tint (background). Not the paler `#fdf1f1` it first had: that could not be told from the page canvas |
| `--danger-500` | `#9f2727` | 14 | | danger border |
| `--danger-700` | `#7a1c1c` | 11 | | danger text on the `-50` tint (AA) |
| `--info` | `#175c8b` | 0 | | `state.info` |
| `--radius-sm` / `-md` / `-lg` | `0.5` / `0.875` / `1.25rem` | 0 | read by Tailwind's own `rounded-sm/md/lg`; see the collision below | radius |
| `--shadow-raised` | `0 12px 32px rgb(36 30 17 / 9%)` | 28 | trader more-panel | elevation for dialogs, sheets and popovers |
| `--space-page` | `clamp(1rem, 2vw, 2rem)` | 6 | the trader shell paddings | page gutter |
| `--font-sans` | `"Vazirmatn", Tahoma, Arial, sans-serif` | — | `html` in both `globals.css` | typography |
| `--muted` | `var(--ink-600)` | 27 | | alias: muted text |
| `--danger-600` | `var(--danger-500)` | 13 | | alias: a danger border or a line of danger text (7.5:1 on white) |
| `--warning-600` | `var(--warning)` | 2 | | alias: a warning border |
| `--accent` | `var(--gold-700)` | 2 | inside `color-mix()` for the crop selection's tint | alias: the crop selection and the "create crop" button |
| `--on-accent` | `#ffffff` | 1 | | text on `--accent` (8.1:1) |
| `--warning-50` | `#fbe5d2` | 2 | | warning tint (background); `--warning` on it is 5.6:1. Not the paler `#fdf4e7` first proposed: that could not be told from `--gold-50` or the page canvas |
| `--surface-sunken` | `#efebe2` | 5 | | a well or an inset background. Never a state on its own: 1.08:1 against the page canvas |

**Roles document 21 §3.2 names that have no token yet:**
- `border.strong`
- `action.secondary`
- `state.neutral`
- tints for info and success (danger and warning have one)
- a distinct `text.muted`, separate from `text.secondary` (`--muted` is an alias of `--ink-600`)

## Declared in phase 0

These seven names were used in `apps/admin-web` and declared nowhere. Every declaration that read one of them was therefore dropped: a text colour inherited its parent's, a background went transparent, and a border took `currentColor`. They arrived with M7 screens and M8, in commits `8c335c9`, `361ae9c` and `fea8475`. Phase 0 declared them in `tokens.css`, as aliases where a token already did the job.

| name | declared as | what it fixed |
|---|---|---|
| `--muted` | `var(--ink-600)` | 27 secondary-text classes that took the colour of the text around them |
| `--danger-600` | `var(--danger-500)` | danger borders and text that were not red, including the error boxes of the correction, decision and mark-sent dialogs |
| `--surface-sunken` | `#efebe2` | wells and inset panels with no background. The two current-item marks that also read it now use the gold mark (`CHOICE` in the bundle workspace) |
| `--accent` | `var(--gold-700)` | the "create crop" button, which had no background, and the crop selection, whose border took the text colour and whose tint was dropped |
| `--on-accent` | `#ffffff` | the same button's text |
| `--warning-50` | `#fbe5d2` | the bank export's two warning panels, which had no tint |
| `--warning-600` | `var(--warning)` | the same panels' borders, which took the text colour |

**`apps/admin-web/test/tokens-are-defined.test.ts` keeps it that way.** It fails on any `var(--name)` in either app or in `packages/ui` that `tokens.css` doesn't declare, and it names the file and the line. It runs in `pnpm test`. To run it alone:

```sh
cd apps/admin-web && pnpm exec vitest run test/tokens-are-defined.test.ts
```

## Radius: class name vs rendered value

Tailwind 4.3.3 declares `--radius-sm`, `--radius-md` and `--radius-lg` inside `@layer theme`. `tokens.css` declares the same three names on `:root` outside any cascade layer. A declaration outside a layer beats one inside, so the project's values win in the browser. Compiling either app's `globals.css` shows both declarations.

| class | uses | value in this repo | Tailwind's default |
|---|---:|---|---|
| `rounded` | 147 | 4px | 4px |
| `rounded-sm` | 0 | **8px** | 4px |
| `rounded-md` | 0 | **14px** | 6px |
| `rounded-lg` | 102 | **20px** | 8px |
| `rounded-xl` | 77 | 12px | 12px |
| `rounded-2xl` | 56 | 16px | 16px |
| `rounded-3xl` | 26 | 24px | 24px |
| `rounded-full` | 13 | pill | pill |

So `rounded-lg` (20px) is rounder than both `rounded-xl` (12px) and `rounded-2xl` (16px). This is why the primary buttons' corners split into a 20px group and a 12px group.

**The owner decided the scale on 2026-11-29, and phase 3 applies it:** three radii named by role, plus a pill. Until then, match the neighbouring elements and add no new 20px corner.

| role | radius | for |
|---|---|---|
| control | 8px | buttons, inputs, selects, chips |
| card | 12px | cards, panels, drawers, dialogs, table frames |
| sheet | 20px | the trader's mobile bottom sheets and major empty-state panels, nothing else |
| pill | full | badges, status chips, avatars |
