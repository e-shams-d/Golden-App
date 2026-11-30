# The design system: tokens into `@theme`, then components

**Written 2026-11-29 on `main` `2a22124`.** This is the plan for step 1 of the UI modernisation the owner asked for.

It has a companion: the project skill `.claude/skills/gold-ui/`. The skill describes the rules as they stand today. This plan describes how they change. Each phase below ends by updating the skill in the same PR, so the skill never describes code that no longer exists.

The plan was written from direct measurement of the code. Every number below comes from `git grep` over the 79 TSX files in `apps/*/app`, `apps/*/components` and `packages/ui/src`, or from compiling both apps' `globals.css` with the repository's own Tailwind (4.3.3). No design plugin was installed, and no screenshots were taken.

## Why this comes first

Several documents already require a semantic token layer, and the code doesn't have one:
- Document 21 §26 puts "semantic design tokens and Persian typography integration" first in its implementation order.
- §28 rule 3 says "implement semantic tokens rather than scattered hard-coded styling".
- Document 11 §4.3 says "the final brand palette may change without requiring business-component rewrites".

Today a palette change would mean rewriting 657 class attributes. Every colour reaches a component as `[var(--primitive)]` inside a `className`, because `packages/config/styles/tokens.css` defines plain `:root` variables and no `@theme` block.

The missing layer has already cost correctness, not just tidiness:
- **Seven undefined token names are in use (55 class uses, all in `apps/admin-web`).**
  - An undefined `var(--x)` is neither a build error nor a lint error. The declaration is dropped when the browser computes it.
  - The visible results:
    - The manual-crop workspace's "create crop" button (`page-preview.tsx`) has no background and reads as bold text. Doc 21 §8.19 makes this workspace mandatory in Phase 1A.
    - The bundle workspace never marks the current file or segment.
    - The bank-export warning panels have no warning tint.
    - The error boxes in the three admin dialogs (correction, decision and mark-sent) get a dark border instead of a red one.
  - `tokens.css` has a comment about the first instance, `--danger-50`, which was fixed by defining it. The same defect has recurred seven times since, because nothing checks for it.
- **Radius names collide with Tailwind's.**
  - `tokens.css` declares `--radius-sm`, `--radius-md` and `--radius-lg` outside any cascade layer. They override Tailwind's theme variables of the same names.
  - So `rounded-lg` renders at 20px, while `rounded-xl` renders at 12px.
  - The primary buttons split into those two corner styles without anyone choosing it.

## What was measured

| measure | value |
|---|---|
| `[var(--…)]` arbitrary classes | 657. The most common: `border-[var(--border)]` 169, `text-[var(--ink-600)]` 111, `bg-[var(--surface)]` 69 |
| `@theme` blocks | 0 |
| Undefined tokens in use | 7 names, 55 uses: `--muted` 27, `--danger-600` 13, `--surface-sunken` 7, `--accent` 3, `--on-accent` 1, `--warning-50` 2, `--warning-600` 2. The first count said 54: it matched only `[var(--…)]` and missed the `var(--accent)` inside the crop selection's `color-mix()`. Phase 0's gate found it |
| Raw colours | 1 Tailwind palette class (`text-slate-600`), 1 `bg-black/5`, 73 plain `text-white`/`bg-white` (43 + 30), 0 hex in `className` |
| Direction | 0 physical direction utilities in the TSX; 12 physical declarations in CSS, all paired with `env(safe-area-inset-*)`, which is correct |
| Dark primary action | 12 distinct hand-written class strings; see below |
| Radius classes | `rounded` 147, `rounded-lg` 102 (20px here), `rounded-xl` 77 (12px), `rounded-2xl` 56, `rounded-3xl` 26 |
| Z-index | `z-40` for the bottom navigation; `z-50` for the skip link, update notice and more-panel. No scale (§3.10 asks for one) |
| Type | `text-sm` 271, `text-xl` 45, `text-xs` 29, `text-3xl` 24; `font-bold` 230, `font-black` 86; `tabular-nums` 0 |
| Doc 21 §8 components | Of its 28 components, `FileUploadPanel` and `SecureFileViewer` exist. None of the 16 general ones checked exists (`PageHeader`, `MoneyDisplay`, `StatusBadge`, `CommandButton`, `ConfirmationDialog`, `WorkQueueTable` and others). `packages/ui` exports `ApplicationShell`, `BidiText`, `FileUploadPanel`, `Icon`, `Instant`/`formatInstant`, `LoginForm`, `SecureFileViewer`, `StateView` |
| Dialogs | 3 admin dialogs are inline panels with `role="dialog" aria-modal="true"`, with no Escape handling and no focus handling. 0 native `<dialog>` |
| Dark mode | none, and correctly so: doc 21 §3.2 and §27 make it an owner decision |

**The 12 class strings for the dark primary action differ in four ways:**
- Corners: 20px through `rounded-lg`, or 12px through `rounded-xl`.
- Height: unset, `min-h-11` (44px) or `min-h-12` (48px).
- Padding.
- States: only 4 have a `disabled:` style, and 1 has a `hover:` style.

## What the owner decides

**The owner took decisions 1–3 on 2026-11-29, as recommended below.** Phase 0 carries decision 1. Phases 1–2 change no pixels. Phase 3 applies decisions 2 and 3.

1. **Two colours that phase 0 needs and the palette doesn't have.** Both are tints of existing state colours, the same move `tokens.css` already made for danger.
   - **`--warning-50` is `#fbe5d2`.** `--warning` (`#8b4a08`) on it is 5.6:1, and every text colour used on it passes AA.
     - **The first proposal, `#fdf4e7`, was rejected after measurement.**
       - It was OKLab ΔE 1.3 from `--gold-50`, the brand tint that also marks the current item. It was also 1.01:1 against the page canvas.
       - About 2 is the smallest difference most people see, so a warning panel looked either selected or untinted.
     - `#fbe5d2` is ΔE 5.1 from `--gold-50`, 4.4 from the canvas and 7.4 from white.
   - **`--danger-50` moves from `#fdf1f1` to `#fde2df`, in its own PR.**
     - The old value has the same weakness: it is ΔE 1.3 from the canvas.
     - Danger must not look fainter than warning.
     - The two tints stay close to each other (ΔE 2.2). Warning and danger are told apart by the border colour (ΔE 8.6 between the two), the icon and the heading word, which doc 21 asks for anyway.
   - **`--surface-sunken` is `#efebe2`, as proposed.** It sits between `--surface-subtle` (`#f6f4ef`) and `--border` (`#d9d3c5`), on the same warm grey. Aliasing it to `--surface-subtle` would make it invisible wherever it sits directly on the page canvas, which uses the same colour.
     - It works for a well or an inset background. Body text stays readable on it: `--ink-950` is 15.6:1 and `--ink-600` is 6.2:1.
     - It cannot carry a state on its own. It is only 1.08:1 against the canvas and 1.19:1 against white, far below the 3:1 that WCAG 1.4.11 asks of a state indicator.
     - So in phase 0, the bundle workspace's current file and segment (`aria-[current=true]:`) get the trader navigation's treatment, `--gold-50` with `--gold-700` text, plus a `--gold-500` border. The tint alone is 1.05:1 against the white panel; the border is 4.1:1, and it is what reaches 3:1.
2. **Touch-target height.** The current code uses `min-h-11` 18 times and `min-h-12` 16 times.
   - What the sources say:
     - Doc 21 §5.3 requires "minimum touch-target sizing" for the trader's primary actions and the mobile crop controls, but gives no number.
     - Doc 21 calls admin desktop-first (§2.1, §19.2) and wants compact density for accountant queues and data grids (§3.8).
     - WCAG 2.1 AA has no target-size criterion. WCAG 2.2 AA asks for 24px, and its AAA level asks for 44px.
     - Apple's guidelines say 44pt; Material Design says 48dp.
   - **Decided:**

     | where | height |
     |---|---|
     | trader, every control | 44px (`min-h-11`) |
     | trader, a screen's primary action, which doc 21 §6.1 wants "reachable by thumb" | 48px (`min-h-12`), full width on a phone |
     | admin, ordinary controls | 36px (`min-h-9`) |
     | admin, compact queues and grids | 32px (`min-h-8`) |
     | admin, the crop controls | 44px |
     | both apps, the floor | WCAG 2.2 AA's 24px, checked by axe's `target-size` rule in the a11y sweep |

     - **The first recommendation was too broad.** It asked for 44px for every control in both apps.
       - Admin's buttons are 30–34px today, and 44px would have made accountant queues a third to a half taller, against §3.8.
       - §5.3 does not ask for that.
3. **Corner radius for controls, cards and sheets.**
   - Doc 21 §3.5 asks for restrained radii: small for controls, medium for cards and drawers, larger only for mobile sheets. It also says to avoid "consumer wallet" rounding.
   - **Six radii are in use today** (compiled with Tailwind 4.3.3 and this repository's override):
     - plain `rounded` is 4px: admin's buttons;
     - `rounded-lg` is 20px through the name collision, not a choice: admin's cards;
     - `rounded-xl`, `-2xl` and `-3xl` are 12, 16 and 24px: the trader's buttons and cards.
   - **Decided:** three radii named by role, plus a pill. The owner chose without the comparison page this section first asked for. Phase 3's screenshots at 320px, 412px and desktop width are where the result is seen.

     | role | radius | for |
     |---|---|---|
     | control | 8px | buttons, inputs, selects, chips |
     | card | 12px | cards, panels, drawers, dialogs, table frames |
     | sheet | 20px | the trader's mobile bottom sheets and major empty-state panels, nothing else |
     | pill | full | badges, status chips, avatars |

     - **What changes:**
       - Admin's buttons go from 4 to 8px, and its cards from 20 to 12px.
       - The trader's buttons go from 12 to 8px, and its cards from 16 or 24px to 12px.
     - **Why:** one scale serves both apps, and a control's radius stays smaller than that of the card around it.
4. **Not in this plan:**
   - dark mode (§3.2, §27)
   - other palette changes (§27). The danger tint in decision 1 is the one the owner took here.
   - an admin density toggle (§3.8, §27)

   Once phases 1–2 land, dark mode becomes one `:root` override block plus the `color-scheme`, `themeColor` and manifest changes and a contrast pass. Whether to do it is the owner's call.

## Phases

### Phase 0: every token that is used exists (one small PR; fixes defects)

**Done on 2026-11-29**, with two changes from what was first written here:
- **The gate's home.** It is `apps/admin-web/test/tokens-are-defined.test.ts`, not a file in `packages/config/test/`.
  - The gate reads both apps, so it has to run where turbo never replays an old result from its cache. Admin-web's test task is such a place (`gates-are-not-replayed.test.ts`).
  - When phase 0 was written, `packages/config`'s test task was not. There, a change confined to an app would have replayed the old green result locally.
- **The current-item mark.** It gained a `--gold-500` border; see decision 1.

- **A gate.** Every `var(--name)` that UI source reads must be declared in `tokens.css`.
  - It reads the `app`, `components` and `src` roots of both apps, `packages/ui/src`, and `tokens.css` itself, including both `globals.css` files.
  - It runs in `pnpm test`, and its failure message gives the reason.
  - Following the repository's convention, it has two halves:
    - a guard that names files it must read and the one use it must find: `--danger-50` in the login form
    - the content check: no undeclared names
  - Negative control: delete `--danger-50` from `tokens.css`. The gate must fail and name `packages/ui/src/login-form.tsx`.
- **Define the seven names in `tokens.css`.** Where a defined token already plays the role, make the name an alias. The names are the authors' own, and they are semantic, so they become seeds of phase 1.

  | name | definition |
  |---|---|
  | `--muted` | `var(--ink-600)` |
  | `--danger-600` | `var(--danger-500)`: 7.5:1 on white, so it works for both its border and its text uses |
  | `--warning-600` | `var(--warning)` |
  | `--accent` | `var(--gold-700)`: the crop selection and the "create crop" button. White on it is 8.1:1 |
  | `--on-accent` | `#ffffff` |
  | `--warning-50`, `--surface-sunken` | the values from decision 1 |

- Replace `text-slate-600` in `packages/ui/src/file-upload-panel.tsx` with `text-[var(--ink-600)]`.
- **Proof:**
  - `pnpm check`
  - the gate's negative control
  - screenshots of the crop workspace, the bundle list and a bank-export warning, before and after. These are the visible fixes.

### Phase 1: the tokens reach Tailwind under semantic names (no visual change)

**Done on 2026-11-30.** 728 classes in 57 files were replaced through 41 pairs, with these changes from what is written below:
- **The names.** The table below was the proposal. Phase 1 used it with one correction and five additions.
  - **The correction:** `text-[var(--danger-600)]` was not mapped to `text-danger`. It is `#9f2727` and `text-danger` is `#7a1c1c`, so the merge would have moved pixels. Its four uses stay arbitrary, and phase 3 merges the two reds.
  - **The additions:**
    - `bg-highlight` (`--gold-500`, the notification count)
    - `bg-action-hover` (`--ink-800`)
    - `bg-danger` (`--danger-700`, a destructive button)
    - `text-accent-inverse` (`--gold-100` on a dark fill)
    - `border-strong` (`--ink-950`)
  - `text-[var(--on-accent)]` became `text-inverse`, as every `text-white` did. All of them sit on a strong fill.
- **`--space-page` is aliased, not moved.** The trader stylesheet reads it inside `max()` with the safe-area insets, so it stays on `:root`, and `--spacing-page: var(--space-page)` serves `p-page`.
- **The radii and the shadow moved into `@theme`.**
  - Tailwind emits a theme variable only where something reads it.
  - The trader stylesheet reads three of them, so the test below checks that each one is emitted with the value `tokens.css` gives it.
  - Emitted alone is not enough: with `--radius-sm` deleted, Tailwind emits its own 4px.
- **Proof 1 became a test, not a one-off script:** `apps/admin-web/test/semantic-classes-are-like-for-like.test.ts`.
  - It compiles every pair with the apps' Tailwind, follows each `var()` to its value, and compares the declarations.
  - It checks that no replaced class is written again.
  - It checks that a misused name generates nothing, which pins the namespace behaviour phase 2 asked for.
  - It checks the emitted variables.
  - Seven controls, all caught.
- **Proof 2: computed styles of every rendered element**, built from `main` and from the branch.
  - Coverage: the a11y sweep's routes (36 admin, and 25 trader at Pixel 7) and 11 admin states with a stubbed API.
  - Result: 3,812 elements and 106,736 property values, with no difference.
  - A control that pointed `bg-panel` at `--surface-raised` produced 201 differences.
  - `<head>` is left out, because Next.js adds prefetch tags to it on a timer.
- **No same-property conflict was created or reordered.** A static scan of every class string found none.
- **The tokens gate lost its guard's anchor.** The login form now reads `--danger-50` through `bg-danger-subtle`. The guard finds the read in the semantic layer instead, and the gate's negative control now names `tokens.css`.

**Add an `@theme inline` block to `tokens.css`.** Each semantic name refers to the primitive it replaces.
- Use Tailwind's property-scoped namespaces. In 4.3.3 they compile as follows (probed while writing this plan):
  - `--background-color-canvas` produces `bg-canvas` and no `text-canvas`.
  - `--text-color-muted` produces `text-muted` and no `bg-muted`.
  - `--border-color-default` produces `border-default`.
- So the names stay short, they say which property they are for, and a misuse like `bg-muted` generates nothing.
- `inline` makes the compiled declaration byte-identical to today's: `bg-panel` compiles to `background-color: var(--surface)`, exactly as `bg-[var(--surface)]` does.

**The proposed mapping.** "Today" is the class as written; "Uses" counts its occurrences in the 79 files.

| today | uses | phase 1 | doc 21 §3.2 role |
|---|---:|---|---|
| `border-[var(--border)]` | 169 | `border-default` | `border.default` |
| `text-[var(--ink-600)]`, `text-[var(--muted)]` | 111 + 27 | `text-muted` | `text.muted` |
| `bg-[var(--surface)]`, `bg-white` | 69 + 30 | `bg-panel` | `surface.panel` |
| `bg-[var(--gold-50)]` | 32 | `bg-accent-subtle` | `accent.gold` (tint) |
| `bg-[var(--surface-raised)]` | 24 | `bg-raised` | `surface.elevated` |
| `bg-[var(--gold-700)]` / `border-[var(--gold-700)]` / `text-[var(--gold-700)]` | 23 / 11 / 6 | `bg-accent` / `border-accent-strong` / `text-accent` | `accent.gold` |
| `border-[var(--gold-500)]` | 22 | `border-accent` | `accent.gold` |
| `bg-[var(--ink-950)]` | 19 | `bg-action` | `action.primary` |
| `text-white` on a dark fill | 43 | `text-inverse` | — |
| `bg-[var(--danger-50)]` / `border-[var(--danger-500)]`, `border-[var(--danger-600)]` / `text-[var(--danger-700)]`, `text-[var(--danger-600)]` | 17 / 14 + 9 / 10 + 4 | `bg-danger-subtle` / `border-danger` / `text-danger` | `state.danger` |
| `bg-[var(--surface-subtle)]` | 11 | `bg-subtle` | `surface.subtle` |
| `bg-[var(--surface-sunken)]` | 7 | `bg-sunken` | — |
| `text-`, `border-[var(--success)]`; `text-`, `border-[var(--warning)]`, `border-[var(--warning-600)]`; `bg-[var(--warning-50)]` | small | `text-success`, `border-success`, `text-warning`, `border-warning`, `bg-warning-subtle` | `state.*` |
| `outline-[var(--focus)]`, `border-[var(--focus)]` | 5 | `outline-focus`, `border-focus` | `focus.ring` |
| `text-[var(--ink-950)]` / `text-[var(--ink-800)]` | 3 / 2 | `text-primary` / `text-secondary` | `text.primary` / `text.secondary` |
| `p-`, `px-[var(--space-page)]` | 6 | `p-page`, `px-page` | spacing |
| `shadow-[var(--shadow-raised)]` | 28 | `shadow-raised` | elevation |

**Move these tokens into `@theme` itself instead of aliasing them:** `--shadow-raised`, `--space-page` (as `--spacing-page`) and the three radii. Their names already sit in Tailwind's own namespaces, and an alias of a variable to itself is a trap.
- Moving `--radius-sm`, `--radius-md` and `--radius-lg` into `@theme` with today's values keeps `rounded-lg` at 20px. It also ends the unlayered override, so the inversion becomes visible in one place.
- Fixing the inversion is phase 3's job, not this phase's: phase 3 applies decision 3.
- Check the emitted CSS: the trader `globals.css` reads `var(--radius-sm)`, `var(--radius-md)` and `var(--shadow-raised)` directly, so those variables must still be emitted.

**The codemod** is a script that applies the table, and its output is reviewed in the PR. `text-white` and `bg-white` need a glance at their context; everything else is mechanical.

**Proof of "no visual change",** in two independent ways:
1. For every pair in the table, compile the old class and the new one and assert that their declaration blocks are identical. This is exact and covers every class.
2. Take a computed-style snapshot over the a11y sweep's routes on `main` and on the branch, and require the diff to be empty. The snapshot records colour, background, border, radius, shadow and font for every element.
   - This catches what (1) cannot: utility order, and an element that carries two classes for the same property.
   - It covers only what the sweep renders, which is mostly empty, error and not-found states.

### Phase 2: gates that keep it that way

Each gate has a guard, a content check and a negative control, as the repository does elsewhere.
- **No raw colours** in `className` or `style`: no hex, no `rgb()`, no Tailwind palette names.
- **No `[var(--` colour classes** after phase 1. Start it as a ratchet if anything is left over. Five are left: four `text-[var(--danger-600)]` and the crop selection's `color-mix()`.
- **Every token-backed class resolves.** Tailwind drops an unknown class silently. That is the same failure as an undefined `var()`, one level up.
  - Compile the apps' CSS with the class candidates found in source.
  - Fail on any candidate in a token namespace (for example `bg-sunkn`) that produced no rule.
  - An exemption must name its mechanism. Dynamic class composition is the expected one.
- **Pin the namespace behaviour this plan relies on.** A probe asserts that `--text-color-*` produces `text-*` only, so a Tailwind upgrade that changes it fails loudly. Phase 1's like-for-like test already does this for the names it declared.

### Phase 3: base components in `packages/ui` (visual change; needs decisions 2 and 3)

- **`Button` first.**
  - Variants: primary (`bg-action`), secondary (bordered) and danger.
  - Sizes from decision 2: 48px (the trader's primary action), 44px (the trader), 36px (admin) and 32px (admin's compact queues).
  - Corners from decision 3: the control radius, under a role name such as `rounded-control`. The card and sheet radii go to the components and screens that own those surfaces.
  - A gate rejects the raw `rounded-lg`, `-xl`, `-2xl` and `-3xl` in UI source once the screens are moved.
  - The a11y sweep gains axe's `target-size` rule (WCAG 2.2 AA) for both apps.
  - Options: full width, loading and disabled states, and link rendering. Many of today's "buttons" are `<Link>`s.
  - It replaces the 12 strings.
- **Then the doc 21 §8 contracts the screens keep re-deriving:**
  - `StatusBadge` (§8.6): an exhaustive mapping in which an unknown status shows "unsupported status". Today `paymentRequestStatusLabel` falls back to the raw value.
    - It must respect the deferral pinned at `apps/admin-web/components/queue-table.tsx:179`. Only two of the eight status vocabularies have reviewed Persian labels, and the other six are shown as raw codes on purpose.
    - So the badge maps the two vocabularies that have labels and shows the code, isolated, for the rest.
    - It gains a vocabulary's labels only when the owner supplies reviewed wording.
  - `MoneyDisplay` (§8.4): it encodes the number-in-`BidiText`, unit-outside rule once.
  - `PageHeader` (§8.1).
  - `ConfirmationDialog` (§8.10) on native `<dialog>` with `showModal()`. That gives focus containment, an inert background and Escape, which the three admin dialogs lack.
    - Their contracts stay. For example, the decision dialog's hash is captured when the dialog opens and is never re-read.
    - So do their tests (`decision-dialog.test.ts` and its siblings).
- Each component gets a test of its contract (§28 rule 37).
- Screenshots go to the owner at 320px, 412px and desktop width.

### Phase 4: typography and numerals

- **Doc 21 §3.3's type roles become theme tokens.** They replace today's spread of sizes, and they reconsider `font-black`, which is used 86 times. §3.3 says not to set long Persian text in all-bold.
- **`BidiText` adds `font-mono`.**
  - The mono stack has no Persian digits, so an amount written with Persian digits inside it probably falls back to a system font rather than Vazirmatn.
  - Check this with a screenshot first.
  - If it holds, identifiers (Latin, monospace) and amounts (Persian, the body font) need two different isolations. That is §3.3's `numeric` role.
- **Tabular numerals for money columns** (§3.3) have 0 uses today. First check whether Vazirmatn supports `tnum`.

### Phase 5: layers and motion

- **§3.10's layers become a z-index scale** (content, sticky, popover, drawer, dialog, overlay) and replace `z-40` and `z-50`. Native `<dialog>` uses the browser's top layer, which removes most of the need.
- **§3.7's motion becomes one duration and easing pair.** Reduced motion is already handled in `tokens.css`.

## Definition of done, for every phase

- `pnpm check` passes in WSL `~/golden-app`: the whole chain, not a subset.
- The phase's own gate passes, together with its negative control.
- For phases meant to change nothing, the computed-style diff is empty. For phases meant to change something, the owner has seen screenshots.
- `.claude/skills/gold-ui/SKILL.md` §6 and `references/tokens.md` are updated in the same PR.

## Order and size

| phase | PRs |
|---|---|
| 0 | one, small |
| 1 | one: a large mechanical diff whose "no visual change" is proven |
| 2 | one |
| 3 | one per component, `Button` first |
| 4, 5 | one each |
