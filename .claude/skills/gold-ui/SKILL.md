---
name: gold-ui
description: "Golden-App UI rules for apps/trader-pwa, apps/admin-web and packages/ui: Persian RTL and bidi, amounts with their units, Persian digits, Jalali timestamps, the design tokens in packages/config/styles/tokens.css and how Tailwind v4 classes reach them, StateView states, the accessibility sweep, and document 21 (the UI design-system spec). Use it whenever you create, restyle, review or fix anything a person sees in either frontend: a page.tsx or component, a className, colours, spacing, buttons, dialogs, forms, money or date display, Persian copy, tokens.css or globals.css. Use it even for a one-line class change and even when nobody says design. Requests may be in Persian (صفحه، دکمه، رنگ، فونت، طراحی، رابط کاربری، موبایل). Load it before frontend-design or any other design skill in this repository: the font, the palette and dark mode are owner decisions those skills must not override."
---

# Golden-App UI rules

This skill covers the two frontends and the package they share:
- `apps/trader-pwa`: the mobile-first PWA that goldsmiths use.
- `apps/admin-web`: the desktop-first operations console.
- `packages/ui`: the components both apps share.

It summarises document 21 (`Implementation Docs/04_Frontend_and_Experience/21_UI_Design_System_and_Screen_Specification.md`) together with the decisions this codebase has already pinned in tests. It was measured on `main` `2a22124` on 2026-11-29, and §6 was updated when phases 0 and 1 of the design-system plan landed.

Sections 1–5 apply to all UI work. Section 6 describes how styling works today, which is not what you'd guess from a typical Tailwind project; read it before changing any class.

## 1. Where decisions live

- **Document 21 is the authority** for tokens, components, screens and RTL rules. Its §0.3 ranks other documents above it: security (doc 12), state transitions (06), domain rules (02) and the API (05). So a visual shortcut never weakens a financial, security or audit rule.
- **A test whose failure message gives a reason is a recorded decision.** Most rules below name the test that enforces them. If your change trips one, read the test's docstring before editing it. The fix is almost always in your code, not in the test.
- **Some questions belong to the owner.** Doc 21 §27 lists them and says the UI "may not invent irreversible answers" to them. They include:
  - the final light palette, and whether dark mode exists
  - the font
  - the default amount unit
  - IBAN masking
  - the formal accessibility target
  - the supported devices
  - whether admin density is user-selectable

  If a task depends on one of these, stop and ask. Don't pick an answer.
- **Doc 21 §28 lists forty coding-agent rules, and they apply to every screen.** Examples: no optimistic "paid" or "approved" state, no generic status PATCH UI, and preview and final exports kept apart. Read §28 before building a new screen.

## 2. Deployment facts that override taste

- **The platform runs only inside Iran, so nothing may load from another origin.** That rules out font CDNs and any third-party script, stylesheet, image or analytics host.
  - Most foreign hosts are unreachable there, so a page waiting on one renders in a fallback until the request fails.
  - The CSP in `packages/config/src/security-headers.mjs` refuses them anyway (`default-src 'self'`, `font-src 'self' data:`).
- **The font is Vazirmatn, self-hosted.** It is declared in `packages/config/styles/tokens.css` (`/fonts/Vazirmatn-Variable.woff2`, `font-display: swap`). Don't add, swap or subset fonts; the font is a §27 owner decision.
- **These rules win over any other design skill, such as `frontend-design`.** Such skills push toward distinctive typefaces, bold palettes, dark themes and expressive motion, and none of that fits here:
  - Gold is a restrained accent. It is never a page background or the main text colour (§3.2).
  - Motion is short and functional. Nothing celebrates a money movement (§3.7).
  - The product should read as "luxury minimalism plus professional fintech". It must not look like a crypto terminal or a jewellery catalogue (§1.1).

## 3. Direction, digits, money and time

Both apps render `<html lang="fa" dir="rtl">`, and both accessibility sweeps assert it.

- **Use logical properties only**: `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `text-end`, `border-s`, `border-e`, `rounded-s`, `rounded-e`. The TSX currently contains no physical direction utilities; keep it that way.
  - Exception: CSS paired with `env(safe-area-inset-left|right)`. Those insets are physical, so `.trader-shell-header` and its siblings in `apps/trader-pwa/app/globals.css` correctly use `padding-left` and `padding-right`.
- **Isolate left-to-right data with `BidiText`** from `@gold/ui`. It renders `<bdi dir="ltr" translate="no">`. Use it for an IBAN, tracking number, UUID, hash, request id, version, filename, or a raw technical timestamp (§4.1). Use this CSS isolation, never invisible control characters. **Only for identifiers, never for words**: it is monospace and left-to-right, so a Persian name or a typed reason inside it comes apart letter by letter («با نک ملی») and reads backwards.
- **A number and its Persian unit never share a left-to-right box.**
  - Write `<BidiText>{n}</BidiText> {unit}`, or leave the whole pair in the right-to-left flow.
  - Inside `dir="ltr"` the pair reads backwards: «تومان ۱۲۰».
  - `apps/trader-pwa/test/amounts-read-right-to-left.test.ts` scans both apps for this.
  - Arrows don't mirror under bidi, so "next" in a right-to-left sentence is `←`.
- **Digits.**
  - Show counts and amounts with `toPersianDigits` from `@gold/localization`. Dates already come out of `Instant` in Persian digits. Keep Latin digits for identifiers people copy or match (§4.2).
  - **Amounts and weights get their thousands grouped**: `toGroupedPersianDigits` («۱٬۲۵۰٬۰۰۰», decimal mark «٫»). It groups the digit string and does no arithmetic, so it is safe past `Number.MAX_SAFE_INTEGER`. The trader app uses it everywhere it shows money or weight; admin shows every amount through `Amount` (`apps/admin-web/components/ui/amount.tsx`), which wraps it. Counts and revision numbers stay on `toPersianDigits`.
  - **An IBAN is shown in groups of four** with the trader's `IbanText` (`apps/trader-pwa/components/iban-text.tsx`): the groups are inline blocks spaced by margin, not by spaces, so a selection copies the IBAN in one piece (§4.6). Not flex items: the browser's plain-text copy ends every block box with a line break, and an `inline-flex` IBAN pasted as seven lines.
  - **A beneficiary's `iban` is stored as typed**: Persian digits, spaces and stray bidi marks all survive (the server compares `normalized_iban`). So wherever an IBAN is copied, compared or cut, read it through `compactIban` from `@gold/localization` (Latin digits, no separators, upper case: the form a bank's app accepts): `CopyButton value={compactIban(one.iban)}`, the last four in a picker. `groupIbanForDisplay` groups that same compact form. A revision's `beneficiary_iban_snapshot` is already normalised, and `compactIban` leaves it as it is.
  - Fold typed input with `normalizeDigits` before calling `Number(...)` on it or sending it. A Persian keyboard types `۱۲۳`, `Number("۱۲۳")` is `NaN`, and `JSON.stringify` then sends `null`.
  - **An amount is digits only once folded.** The server takes a base-10 integer string with no separator, decimal point or exponent (`services/backend/app/core/money.py`). Refuse anything else before the form is sent, in words (`t("money.digitsOnly")`), as the trader's new-request, correction and claim forms do. Never strip a separator silently: `1.250.000` and `1,250` are guesses about what was meant.
  - `apps/admin-web/test/typed-amounts-are-folded.test.ts` enforces this. The wire form is ASCII by decision (`tests/backend/test_payment_amount_wire.py`).
- **Money belongs to the server.**
  - Never convert IRR↔Toman or total amounts in the browser: no `* 10`, no `/ 10`, no live "= X ریال" preview. `apps/trader-pwa/test/no-money-arithmetic.test.ts` checks both apps.
  - Never infer the unit from the size of the number.
  - Never use a JavaScript float for a canonical amount.
  - Keep the entered value and unit visible next to the canonical amount (§4.3, §4.4, §8.3).
- **Timestamps.**
  - Render every timestamp the API sends with `Instant` (or `formatInstant`) from `@gold/ui`. It shows the Jalali date and the Tehran clock in Persian digits, and keeps the exact server value for audit (§4.5).
  - Printing `{row.created_at}` raw fails `apps/admin-web/test/timestamps-are-readable.test.ts`.
  - A `datetime-local` value that a person types is Tehran wall-clock time. Convert it with `tehranWallClockToInstant` (`apps/admin-web/test/wall-clocks-are-tehran.test.ts`). A `type="time"` cutoff rule is deliberately exempt.

## 4. Copy and status labels

- **Persian text goes through `t("key")`**, with the key in `packages/localization/src/messages.ts`. Today there are about 1,200 calls and 931 keys. The two inline Persian headings in `apps/trader-pwa/app/evidence/page.tsx` are leftovers, not a pattern to copy.
- **Show a server refusal through `errorMessage(...)`, never as `body.error.message`.** The server's constant messages are English. `errorMessage` translates them and passes through only the messages written for one specific case (`apps/admin-web/test/server-errors-are-translated.test.ts`).
- **Status labels: use a reviewed label where one exists, and never invent one.**
  - Two status vocabularies have reviewed Persian labels: `paymentRequestStatusLabel` and `goldOrderStatusLabel` from `@gold/localization`. `tests/backend/test_status_labels_agree.py` keeps both equal to the backend's enums.
  - The trader app shows statuses only through these labels. Before PR #207, a trader screen rendered `{order.status}` and traders saw `sent_to_bank` in English.
  - Admin uses them wherever one of these two vocabularies stands alone: the request list and page, the gold list and order page, a receipt's order status, a publication's request status. The queue table keeps raw codes for every row, because its column mixes eight vocabularies.
  - The other six vocabularies have no reviewed labels yet. Admin shows them as raw codes inside `BidiText`, on purpose. The comment at `apps/admin-web/components/queue-table.tsx:179` explains why: a guessed Persian translation of a financial state is a claim the software cannot support, and an operator can search for a code.
  - Don't translate those codes yourself. The wording is the owner's to supply.
- **Status is never colour alone** (§3.2, §5.2). The text carries the meaning; colour only supports it.

## 5. Screens, states and accessibility

- **Every screen handles its states with `StateView`** from `@gold/ui`.
  - `KIND_FOR_APPLICATION_STATE` maps doc 21 §7's eighteen states onto its eight kinds.
  - A confirmation uses the `success` kind. One that borrowed `empty` printed «بدون داده» over real data (F-10, `apps/admin-web/test/state-kinds-are-not-borrowed.test.ts`).
  - Never show a zero total while data is loading (§7.1).
- **No optimistic financial state.** Show approved, paid, sent, published or dispatched only after the server confirms it (§28 rule 30). The docstring of `apps/admin-web/components/decision-dialog.tsx` explains why.
- **Add each new `page.tsx` to its app's `tests/a11y/shell.spec.ts` list in the same change.**
  - `apps/trader-pwa/test/screens-are-swept.test.ts` and `apps/admin-web/test/download-and-sent.test.ts` fail when the sweep never opens a screen. A dynamic route counts by its static prefix.
  - They also fail when a listed path has lost its page.
- **What the sweep asserts on every route:**
  - `lang="fa"` and `dir="rtl"`
  - a visible `<h1>`
  - exactly one main landmark
  - axe with the tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa`
  - in the trader app only, no horizontal overflow

  Trader runs at Pixel 7 (412px) and again at 320×568, so design trader screens for 320px. Admin runs at Desktop Chrome size.
- **A trader screen's own surface is `.trader-page`** (`apps/trader-pwa/app/globals.css`): a full-width sheet under the header on a phone, a bordered 12px card from 40rem. Don't wrap a screen in a rounded, shadowed card again; at 320px the two nested frames cost a fifth of the width.
- **Trader mobile components** (`apps/trader-pwa/components/`): `SegmentedChoice` for two or three exclusive options such as the amount or weight unit (not a `<select>`), `PasswordInput` with show/hide (label it with `htmlFor`, never by wrapping: a wrapping label takes in the button's «نمایش گذرواژه», and so does any hint placed between a wrapping label and its field), `ListSkeleton` for a list's first load (errors and empty still use `StateView`), `BackLink` above a detail screen's title, and `CreateDisclosure` to fold a creation form above its list. `ConfirmSheet` (in `review-sheet.tsx`: a backend test refuses the string `/confirm` in the trader gold-order page) is the trader's confirmation before a financial command (send a request, hand over an order, acknowledge receipt, agree with a published result): a native `<dialog>` with `showModal()`, focus on cancel, Escape and backdrop cancel except while busy; summarise what the server holds, not what a form holds. `ProblemSummary` opens a form's list of errors (`role="alert"`): each line names its field and links to it, and the message also sits under the field. Reuse them before writing another.
- **Using `ConfirmSheet`.**
  - Render it unconditionally and drive `open` from state. A command that succeeds often removes the button that opened the sheet (`allowed_actions` changes), and a sheet rendered behind that button's condition is torn out of the page while open.
  - `onCancel` also runs when the browser closes the sheet itself: Android's back gesture and a second Escape close a modal even after `cancel` was refused. Keep it a plain "set closed".
  - After a command, focus the line that says what happened (`tabIndex={-1}`, as the request page's «ارسال شد» and the result page's recorded answer do), in an effect that waits until the sheet's state is closed. The page behind an open modal refuses focus, and closing the sheet hands focus back to its opener.
  - It sits above the home indicator (`.trader-confirm-sheet-body` pads by `env(safe-area-inset-bottom)`) and locks the page's scroll while open.
- **Admin console components** (`apps/admin-web/components/ui/`, desktop density, phase 2 of the UX work):
  - `PageHeader` starts every screen inside `AdminShell`, in every state (loading, refused and failed too): a breadcrumb `nav` («مسیر صفحه») from the dashboard, the `<h1>`, a description and actions. Pass `crumbs={[]}` one level below the dashboard; on a detail page the last crumb is the way back to its parent (a payment attempt's request, a receipt's gold order), so a separate "back" link is not needed. `titleId` names the `<h1>` for a section labelled by it.
  - `AdminDialog` is the console's modal and its only overlay: native `<dialog>` with `showModal()`, Escape and backdrop cancel except while busy, focus returned to the opener on close (also when the dialog unmounts), and to the main landmark when the opener went with the form a command removed. It focuses the element marked `data-autofocus`, not React's `autoFocus`: cancel on a plain confirmation, the first field where it asks for input. It opens and closes in a layout effect and has no exit animation, because its contents render only while open. `DialogSummary`/`SummaryRow` show what the server holds above the confirm; `DialogActions` is the act-then-cancel pair. Temporary passwords (a staff reset, the trader recovery queue) have no `CopyButton` on purpose: they are read out, and on a shared machine a clipboard outlives the page.
  - **Every money command confirms with a summary first** (the owner's choice, 2026-12-12). `ConfirmDialog` is the shape: the form's submit, Enter included, captures the exact request in state, the dialog shows that captured value (never the live form) beside what the server holds, and the confirm sends it unchanged; the dialog closes only after the server answered and the page re-read. It covers recording a bank result (paid, failed, retry needed, new attempt), confirming an incoming payment, pricing, dispatching (danger tone when the payment guard is overridden) and closing a gold order, publishing a result, and marking a request eligible (which sends the revision the summary showed). The batch decision, mark-as-sent, the publication correction, the staff and trader password resets and suspending a staff account have their own `AdminDialog`. Bank profile activation keeps its inline two-click confirm.
  - `Amount` (grouped Persian digits, unit as a sibling), `Weight` (grouped weight, then `goldWeightUnitLabel`; a string throughout), `typedRials` (a typed amount folded and held to whole digits, or `null`: `Number` would read «1e6» as a million, so anything but digits is refused and the summary shows exactly the number sent), `IbanText` (groups of four as inline blocks spaced by margin, so a mouse selection copies the stored IBAN in one line; as flex items it pasted as seven lines), `CopyButton` (text button «کپی», the trader's `common.copy` words; copies the stored value, announces the result, and gives focus back after the textarea fallback that plain HTTP needs). Every IBAN, tracking number and request number on screen has one; identifiers go in `BidiText`, never a bare `dir="ltr"` span, so they also carry `translate="no"`.
  - `PasswordInput` (show/hide) on every password field, labelled with `<label htmlFor>` rather than by wrapping: a wrapping label takes in the button's «نمایش گذرواژه» and the field's accessible name ends with it.
  - Lists: every admin table uses the `.admin-table` / `.admin-table-wrap` classes in `app/globals.css` (row hover, `.admin-num` for tabular digits, and a header that sticks because the frame is capped at the screen's height: a frame that only scrolled sideways kept `position: sticky` from ever sticking), `TableSkeleton` / `PageSkeleton` for a first load only, `SearchField` + `matchesQuery` to narrow rows already loaded (`fold`: Persian digits, Arabic «ي»/«ك», the ZWNJ), `SegmentedControl` for two to five exclusive filters.
  - `useRowSelection(ids, scope)`, `RowCheckbox`, `SelectionBar`: pick rows to **copy their references at once, and nothing else**; a new `scope` (another page, sort or server filter) clears the ticks. The owner chose on 2026-12-12 that no decision is ever applied to a group; don't add a group approve, reject, start or send.
  - `KeyboardShortcuts` (mounted by `AdminShell`): `/` focuses the page's `[data-page-search]`, `g` then a letter opens a section, `?` lists them. Keys match by character or by physical key (`KeyboardEvent.code`), because with the Persian layout active G types «گ» and `?` types «؟». No shortcut acts, and none fires while typing in a text field or while a dialog is open.
  - Motion is the trader's in desktop form (`.admin-press` scale 0.98, `.admin-dialog` settling 1rem, `.admin-spinner`, the navigation unfolding), at the end of `apps/admin-web/app/globals.css`.
  - **Nothing moves when data arrives.** `html { scrollbar-gutter: stable }` in admin's `globals.css` keeps the room for a classic scrollbar, which in a right-to-left page otherwise pushes everything sideways the moment a list makes the page scroll (Lighthouse CLS 0.298 on the gold order page before it). A loading state takes the shape of what replaces it, as `SessionPanel`'s does (CLS 0.11 on the dashboard before it). Playwright hides scrollbars by default, so only Lighthouse or a browser launched without `--hide-scrollbars` shows the first.
  - Below the `lg` breakpoint the admin navigation folds behind one button naming the current section (`packages/ui/src/admin-navigation.tsx`); the current item carries `aria-current="page"` and the `CHOICE` border.
- **Each page has exactly one `<main>`.** A screen wraps itself in its app's shell: `TraderShell` (`apps/trader-pwa/components/trader-shell.tsx`) or `AdminShell` (`apps/admin-web/components/admin-shell.tsx`). Both render `ApplicationShell`, which renders the `<main>`, so a page inside a shell renders a `div`. Only standalone pages render their own `<main>`: login, register, recover-password, offline, error, not-found, loading and `states/[kind]`.
- **Touch targets: the owner decided the sizes on 2026-11-29, and phase 3 builds them into `Button`.**
  - Trader: at least `min-h-11` (44px) for every control, and `min-h-12` (48px) for a screen's primary action.
  - Admin: `min-h-9` (36px) for ordinary controls, `min-h-8` (32px) in compact queues and grids, and `min-h-11` for the crop controls. Doc 21 calls admin desktop-first (§2.1, §19.2) and wants compact density for accountant queues (§3.8). Its touch-target rule (§5.3) covers the trader's primary actions and the mobile crop controls.
  - The sweep's WCAG 2.1 tags contain no target-size rule, so nothing catches a small target until phase 3 adds axe's `target-size` (WCAG 2.2 AA, 24px).
- **Keyboard and focus.**
  - Keep the global `:focus-visible` outline from `globals.css`. Never write `outline-none` without a visible replacement.
  - Escape closes non-destructive overlays (§5.1).
  - Enter never fires a financial command without a confirmation step (§5.1).
- **The on-screen keyboard (trader).**
  - Every input, select and textarea renders at 16px or more (`text-base`). Below that, iOS zooms the whole page on focus. A `text-sm` label must not leave its control at 14px.
  - Give a field its keyboard: `inputMode="decimal"` or `"numeric"` for amounts, `"tel"` for phone numbers (`LoginForm` takes `identifierInputMode`; it also takes `className`, `renderPasswordInput` and `passwordAside`, which the trader login uses for its full-width phone layout, the show/hide `PasswordInput`, and «forgot password» under the password field, where people look for it), and `enterKeyHint` where the next step is clear.
  - The viewport sets `interactiveWidget: "resizes-content"`. `KeyboardWatcher` (`apps/trader-pwa/components/keyboard-watcher.tsx`, mounted in `Providers`) sets `data-keyboard-open` on `<html>` while a text field has focus **and** the visual viewport is more than a fifth shorter than its tallest; `globals.css` hides the bottom bar, the update notice and the sign-in mark under that attribute. Focus alone is the wrong signal: Android keeps focus in the field after back closes the keyboard, and a hardware keyboard opens none. Don't add another fixed bottom element without adding it to that rule.
  - The show/hide button of `PasswordInput` keeps focus in its field (`onMouseDown` prevented), so the keyboard doesn't drop and rise again on each tap.
  - Inputs carry `scroll-margin-block: 6rem`, so a focused field scrolls clear of the header and the bar.
- **Trader sign-in and registration** open with `AuthBrand` (the app's icon and name), and the form is `.trader-auth-form`: full width on a phone, a card from 40rem. The mark hides below 32rem of height and while the keyboard is up, so the sign-in button stays in view.
- **Trader navigation.** `TraderShell` passes Next's `Link` as `ApplicationShell`'s `linkComponent`, so a tab is a client-side move: the shell and its bar stay, and the next screen starts from the session in memory (`lastKnownTraderSession` in `apps/trader-pwa/src/session.ts`, a display hint only; every command is still the server's to refuse). Sign-in and sign-out call `forgetTraderSession`. The «بیشتر» panel closes on an outside tap, on a link, on Escape (focus back on its summary) and on the back gesture.
- **Installed app (trader).** `app/layout.tsx` sets `appleWebApp.statusBarStyle: "black"`, matching the dark `themeColor` Android already paints, and turns iOS `formatDetection` off, so a tracking or request number never becomes a phone link. The manifest carries an `id` and a `short_name`.
- **Copy and share (trader).** Put `CopyButton` (`apps/trader-pwa/components/copy-button.tsx`) beside a value a trader re-types elsewhere: an IBAN, a tracking, request or order number. It copies the value in the form another app accepts, never the grouped or Persian-digit display: an identifier as stored, an IBAN through `compactIban`. Don't add it to a masked value. `ShareCardButton` shares only the published result card file, through the phone's share sheet, and composes no text; it is absent where the browser cannot share files. It fetches the card as soon as sharing is possible, because iOS refuses a share once an awaited download has outlived the tap. Don't build a share that writes amounts or names into a message.
- **Icons come from `Icon`** in `@gold/ui` (`ICON_NAMES`). It is `aria-hidden` and `focusable="false"` by default, so an icon-only control must carry its own accessible name, for example `aria-label` on the button.
- **Motion:** `transition-colors` for state feedback is enough. `tokens.css` already handles reduced motion globally (`::backdrop` too, in a rule of its own: `*` does not match it, and a browser that does not know it would drop a whole selector list naming it), and declares `--motion-fast` (120ms), `--motion-base` (220ms) and `--ease-out`. The trader's motion lives in one block at the end of `apps/trader-pwa/app/globals.css`: press feedback (scale 0.97), the sheet rising, panels unfolding, a screen settling 8px, and `.trader-spinner`. It animates transform and the backdrop only, never the opacity of content, because the a11y sweep measures contrast.

## 6. Styling: how it works today

- **Use the semantic classes.** Phase 1 of the design-system plan put the tokens into Tailwind under names that say what they paint. They are declared in `@theme inline` in `packages/config/styles/tokens.css`:
  - backgrounds: `bg-panel`, `bg-raised`, `bg-subtle`, `bg-sunken`, `bg-accent-subtle`, `bg-accent`, `bg-highlight`, `bg-action` (with `hover:bg-action-hover`), `bg-danger-subtle`, `bg-danger` and `bg-warning-subtle`;
  - text: `text-primary`, `text-secondary`, `text-muted`, `text-accent`, `text-accent-inverse`, `text-inverse`, `text-danger`, `text-success` and `text-warning`;
  - borders: `border-default`, `border-strong`, `border-accent`, `border-accent-strong`, `border-danger`, `border-success`, `border-warning` and `border-focus`;
  - others: `outline-focus`, `shadow-raised`, `p-page` and `px-page`.

  `references/tokens.md` gives the primitive behind each name.
  - **Each name lives in its own property's namespace.** So `text-panel` or `bg-muted` generates nothing. Tailwind drops an unknown class without a word, so a misspelt name paints nothing and fails no build. Look at the screen.
  - **Don't write `bg-[var(--…)]`, `bg-white` or `text-white` for a role that has a name.** `apps/admin-web/test/semantic-classes-are-like-for-like.test.ts` fails on the 41 classes phase 1 replaced, and holds every name to the value of the class it replaced.
  - **If a role has no name,** add one to the `@theme inline` block in the same change, pointing at a primitive, with a comment saying what it is for.
  - **Three `text-[var(--danger-600)]` remain on purpose.** That is a lighter red than `text-danger`, and phase 3 merges the two. Don't copy them.
- **Use only tokens that `tokens.css` defines.**
  - An undefined `var(--x)` is neither a build error nor a lint error. The declaration becomes invalid when the browser computes it, so a text colour silently inherits, a background goes transparent and a border takes `currentColor`.
  - `apps/admin-web/test/tokens-are-defined.test.ts` fails on any `var(--name)` in either app or in `packages/ui` that `tokens.css` doesn't declare. It runs in `pnpm test`.
  - It exists because this happened twice. The second time, admin used seven names that were never declared, and the manual-crop workspace's "create crop" button had no background. Phase 0 declared them, mostly as aliases: `--muted` is `--ink-600` and `--accent` is `--gold-700`. `references/tokens.md` lists them.
  - Since phase 1 most reads sit in the semantic layer of `tokens.css` itself, so a mistyped primitive there is what this gate now catches first. A new primitive gets a comment in `tokens.css` saying what it is for.
- **No raw colours.**
  - No hex or `rgb()` in `className` or `style`.
  - No Tailwind palette colours. Phase 0 replaced the last palette text colour. `bg-black/5` on the `<pre>` of `apps/admin-web/app/requests/[requestId]/publication/page.tsx` is the one tint left, for phase 2's gate to decide.
  - `text-white` and `bg-white` are gone: `text-inverse` and `bg-panel` replaced them.
- **Mark a current or selected item with more than a tint.** `bg-accent-subtle` (`--gold-50`) is 1.05:1 against white, so nobody can see it alone. Use the bundle workspace's `CHOICE` (`apps/admin-web/app/bank-result-bundles/[bundleId]/page.tsx`): `bg-accent-subtle`, `text-accent` and a `border-accent` border. The border is 4.1:1 against white, which meets the 3:1 that WCAG 1.4.11 asks of a state. Set `aria-current` as well, so the state is not carried by colour alone.
- **Radius names don't mean what Tailwind says.**
  - `tokens.css` declares `--radius-sm`, `--radius-md` and `--radius-lg` (0.5, 0.875 and 1.25 rem) in `@theme`, replacing Tailwind's values for those names. Before phase 1 it did so from outside any cascade layer, with the same result.
  - So in this repository `rounded-sm` is 8px, `rounded-md` 14px and `rounded-lg` 20px. `rounded-xl` (12px) and `rounded-2xl` (16px) keep Tailwind's values.
  - **`rounded-lg` is rounder than `rounded-xl`.** Choose by the rendered value and match the neighbouring elements.
  - Doc 21 §3.5 asks for restrained radii: small for controls, medium for cards.
  - **The owner decided the scale on 2026-11-29:** control 8px, card 12px, sheet 20px (the trader's mobile sheets only), and pill. `tokens.css` names them `--radius-control`, `--radius-card` and `--radius-sheet`, so the classes are `rounded-control`, `rounded-card` and `rounded-sheet`. **Both apps and `packages/ui` use only these and `rounded-full`** (admin and `packages/ui` moved in the admin UX pass, 2026-12-12). Add no new 20px corner outside a trader sheet.
- **Elevation:** use `shadow-raised`, and only for dialogs, drawers, sticky summaries, popovers and mobile sheets, not every card (§3.6). For anything else, prefer `border-default`.
- **Z-index:** there is no scale yet, though §3.10 asks for one.
  - `z-40`: the bottom navigation.
  - `z-50`: the skip link, the update notice and the "more" panel.

  Don't add a new number.
- **No base components exist yet.**
  - Of doc 21 §8's components, only `FileUploadPanel` and `SecureFileViewer` exist. The general ones don't: `CommandButton`, `MoneyDisplay`, `StatusBadge`, `ConfirmationDialog`, `PageHeader` and the rest.
  - `packages/ui` exports only `ApplicationShell`, `BidiText`, `FileUploadPanel`, `Icon`, `Instant`/`formatInstant`, `LoginForm`, `SecureFileViewer` and `StateView`. `FileUploadPanel`'s only user is the trader's evidence screen: its file picker is a 48px control, full width on a phone, whose focus ring is drawn from the hidden input (`has-[:focus-visible]`).
  - The dark primary action is hand-written as 12 different class strings across the two apps. Until a `Button` exists, reuse the closest existing string verbatim rather than writing a 13th. At minimum give it the decided height (`min-h-12` for a trader primary action, `min-h-9` in admin) and `inline-flex items-center justify-center`, plus `disabled:opacity-60` if it can be disabled.
  - Until shared ones exist, each app keeps its own, outside `packages/ui`: admin's `PageHeader` and `ConfirmDialog` in `apps/admin-web/components/ui/`, the trader's `ConfirmSheet`.
- **No inline dialog panels.** Every admin overlay is an `AdminDialog`; `correction-dialog.tsx` was the last panel marked `role="dialog" aria-modal="true"` with no Escape and no focus handling, and moved on 2026-12-12. Don't write that pattern again.

The plan that changes this section is `docs/handoff/UI_DESIGN_SYSTEM_PLAN.md`. **When one of its phases lands, update this section in the same PR.** A skill that describes yesterday's code teaches the next session to undo today's work.

## 7. Before you call a UI change done

1. **Run the chain CI runs**, in WSL `~/golden-app`: `pnpm check`. It covers `validate:static`, `check:public-env`, `openapi:check`, lint, typecheck, test, `test:platform`, build and `test:a11y`. A subset proves things only about that subset.
2. **Look at the screen.** Check trader at 320px and 412px, and admin at desktop width. The `run` skill can start the app and take screenshots. A passing test is not proof that a screen reads well.
3. **Keep this skill accurate.** If your change alters a fact stated here (a token, a component or a test), edit this skill in the same change.
