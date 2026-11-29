# Tokens: what exists, what each one is for, and what is missing

This file was measured on `main` `2a22124` (2026-11-29). It scanned the 79 TSX files under `apps/*/app`, `apps/*/components` and `packages/ui/src`, plus both `globals.css` files. Refresh it when `packages/config/styles/tokens.css` changes.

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
| `--ink-600` | `#5b5549` | 111 | trader bottom-navigation links | supporting and metadata text: `text.secondary` / `text.muted` |
| `--border` | `#d9d3c5` | 169 | trader more-panel | `border.default` |
| `--gold-50` | `#fff9e8` | 32 | current navigation item | gold tint for the selected or current item |
| `--gold-100` | `#f8edc5` | 1 | `::selection`, pressed navigation | gold tint, stronger |
| `--gold-500` | `#a97216` | 23 | | `accent.gold` for borders and highlights |
| `--gold-700` | `#70470b` | 40 | current navigation text | strong accent for text on a gold tint, and gold fills |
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

**Roles document 21 §3.2 names that have no token yet:**
- `border.strong`
- `action.secondary`
- `state.neutral`
- tints for warning, info and success (danger is the only state with a tint)
- a distinct `text.muted`, separate from `text.secondary`

## Used, but not defined anywhere

None of the names below is defined in `tokens.css`, in either `globals.css`, or in any component. So every declaration that reads one of them is dropped:
- a text colour inherits its parent's colour
- a background becomes transparent
- a border takes `currentColor`

All of them are in `apps/admin-web`. They arrived with M7 screens and M8, in commits `8c335c9`, `361ae9c` and `fea8475`. Phase 0 of the plan fixes them, and until then don't add new uses.

| name | uses | where | what it breaks today | defined token for the same role |
|---|---:|---|---|---|
| `--muted` | 27 | the bank-result-bundles pages, `recover-password`, `bundle-batch-link`, `crop-canvas`, `segment-candidates` | "muted" text renders at full ink colour | `--ink-600` |
| `--danger-600` | 13 | bank-exports detail, both bank-statements pages, batch version detail, the correction, decision and mark-sent dialogs | danger borders and text are not red | `--danger-500` for a border, `--danger-700` for text |
| `--surface-sunken` | 7 | both bank-result-bundles pages, `crop-canvas` | backgrounds are transparent, and the current page in the bundle workspace (`aria-[current=true]:`) gets no highlight | `--surface-subtle` for a well inside a white panel. A current-item state needs more than a tint, so use `--gold-50` with `--gold-700` text, as the trader navigation does |
| `--accent` | 2 | `crop-canvas` (the selection rectangle), `page-preview` (the "create crop" button) | the button has no background and reads as bold text; the selection has no tint | none fits; phase 0 decides between `--gold-700` and `--focus` |
| `--on-accent` | 1 | `page-preview` (the same button's text) | the text inherits its colour | white on a dark fill |
| `--warning-50` | 2 | bank-exports detail (two warning panels) | the panels have no warning tint | none; the palette has no warning tint yet |
| `--warning-600` | 2 | the same two panels | the border renders in the text colour | `--warning` |

**To check your own change**, run this from the repository root. It must print nothing that your change introduced:

```sh
comm -23 \
  <(git grep -ohE 'var\(--[a-z0-9-]+\)' -- apps/trader-pwa/app apps/trader-pwa/components apps/admin-web/app apps/admin-web/components packages/ui/src | grep -oE -- '--[a-z0-9-]+' | sort -u) \
  <(grep -oE -- '^\s+--[a-z0-9-]+' packages/config/styles/tokens.css | tr -d ' ' | sort -u)
```

Today it prints exactly the seven names above.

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
