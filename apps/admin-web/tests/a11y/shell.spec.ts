import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const paths = [
  "/",
  // Added by screens slice 4, because `TRACE-SCREENS-001` found them missing the moment it was
  // written. Neither belongs to the screens plan — which is the point: the obligation compares the
  // list against the routes that *exist*, and softening it to "the screens this plan added" would
  // have left the first page every operator sees unchecked since M3.
  //
  // `/login` is that page. `/requests/[requestId]` arrived with M5 slice 8 and was the one route of
  // that slice nobody swept.
  "/login",
  "/requests/00000000-0000-4000-8000-000000000003",
  "/states/loading",
  "/states/error",
  "/states/empty",
  "/states/forbidden",
  "/states/conflict",
  // The three kinds slice 10C added. Listed here and not derived from `STATE_KINDS`
  // deliberately: this file is the check, and a check that iterated the same list the
  // pages are generated from would pass over a kind that renders nothing at all.
  "/states/precondition",
  "/states/idempotency",
  "/states/timeout",
  // The two kinds F-10 added. By hand, for the reason given above: a kind this list
  // does not name is a kind whose page nobody checks.
  "/states/success",
  "/states/info",
  // The approval screen, added with the screen rather than after it. This suite keeps a
  // fixed list precisely so a new page is a visible edit rather than an oversight — a
  // screen outside the list is a screen nobody checks.
  //
  // It renders here against no backend, so what is asserted is its failure state. That is
  // the state most likely to ship without a heading or without an announced region, and
  // it is the one an operator sees on the worst day.
  "/traders",
  // The two screens that finally give slice 8E's ten routes a way to be reached. Added with
  // the screens rather than after them — this suite keeps a fixed list precisely so a new
  // page is a visible edit, and against no backend both render their failure state, which
  // is the one an operator meets on the worst day.
  "/admin-users",
  "/roles",
  // M5 slice 8. The accountant's queue, added with it for the reason stated twice above — and
  // the reason is not theoretical here: `pnpm check` passed on this branch before this line
  // existed, over a screen the sweep had never opened.
  "/requests",
  // M7 screens slice 1. The approval queue and one version's detail, added with them for the
  // reason stated three times above. The detail path uses obviously-fake ids: against no backend
  // it renders its "not found" state, which is a real state a manager reaches by following a
  // stale link — and it is the state most likely to ship without a heading.
  "/batches",
  "/batches/00000000-0000-4000-8000-000000000000/versions/00000000-0000-4000-8000-000000000001",
  // M7 screens slice 3. The bank file, added with it for the reason stated four times above. A
  // fake id again, so this opens the "not found" state — and here that state matters more than
  // most: somebody following a link to an export that was voided and replaced lands on exactly
  // this page, and they need to be told which of the two things happened.
  "/bank-exports/00000000-0000-4000-8000-000000000002",
  // M8 slice 6. The bank-result queue and the review workspace.
  //
  // The workspace matters more than most entries here: it is the only screen in this application
  // built around a pointer gesture, and §16 `:1039` requires its controls to be keyboard-operable.
  // A sweep that skipped it would leave that claim resting entirely on `workspace-screens.test.ts`
  // reading source — which can see that a labelled number input exists and cannot see whether a
  // person can reach it.
  "/bank-result-bundles",
  "/bank-result-bundles/00000000-0000-4000-8000-000000000003",
  // M11 Screens slice 1. The notification list, in the sweep from the moment it exists.
  //
  // `TRACE-SCREENS-001` was written as "compare the sweep against the routes that exist"
  // rather than "the screens this plan adds", and that is the only reason it caught
  // `/login` being unswept since M3. A new page that is not added here fails it immediately,
  // which is the intent: the sweep is a list of what a person can open, not of what somebody
  // remembered.
  "/notifications",
  // M11 Screens slice 2. One dynamic route serves all sixteen queues, so one concrete queue
  // name covers the screen. `new-requests` deliberately: it is the queue carrying the
  // compatibility response model, so a break there is visible here as well.
  "/queues/new-requests",
  // M11 Screens slice 4. The centre's result surface: one attempt's bank result, and the
  // publication screen for one request. Concrete ids because the sweep drives a browser —
  // with no such rows both pages render their failure state, which is what somebody
  // following a stale link sees and the state most likely to ship without a heading.
  "/payment-attempts/00000000-0000-4000-8000-000000000004",
  "/requests/00000000-0000-4000-8000-000000000005/publication",
  // M11 Screens slice 5. The centre's order list and the pricing workspace. A concrete
  // id because the sweep drives a browser and a prefix match is not evidence that a
  // page was rendered.
  "/gold-orders",
  "/gold-orders/00000000-0000-4000-8000-000000000006",
  // M11 Screens slice 6. The incoming payment review screen. A concrete id, because a
  // prefix match is a compromise for a family of dynamic routes rather than evidence that
  // any one of them rendered.
  "/incoming-payments/00000000-0000-4000-8000-000000000007",
  // M11 Screens slice 9. The review task screen, which the reconciliation queue now opens.
  "/review-tasks/00000000-0000-4000-8000-000000000008",
  // M11 Screens slice 10. Changing your own password.
  "/password",
  // M0 slice B. Bank configuration: the list with its two forms, and one profile's versions.
  // Both, because they fail differently — the list renders forms with no session, the detail
  // renders a table and an activation control whose confirmation step is its own markup.
  "/bank-configuration",
  "/bank-configuration/00000000-0000-4000-8000-000000000009",
  // M0 slice F. Recovery, and the one page in this sweep that renders its **working** state rather
  // than its failure state — it needs no session by design, which is the whole point of it. A form
  // an unauthenticated person fills in is exactly the kind that ships without labels, and this is
  // the only check that opens it.
  "/recover-password",
  // The trader password-recovery queue: a list with a reason field and two buttons per row.
  "/trader-password-recovery",
  // M0 slice D. Statement import: the list with its upload form, and one statement's run history.
  // Both, because they fail differently — the list renders a file input and two selects with no
  // session, the detail renders a definition list and a button whose label changes with the state.
  "/bank-statements",
  "/bank-statements/00000000-0000-4000-8000-000000000010",
] as const;

for (const path of paths) {
  test(`Admin shell accessibility smoke: ${path}`, async ({ page }) => {
    await page.goto(path);

    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // **Exactly one main landmark**, which axe is not asked and cannot be without a
    // decision nobody has made: `landmark-no-duplicate-main` is in the best-practice tag
    // set and this suite runs the four wcag sets. So the page was opened here, checked,
    // and the question never put.
    //
    // The count is wrong in both directions. Two mains gives "skip to main content" a
    // second destination; none leaves the document with no body to skip to, which is what
    // the state pages here rendered until the trader app's copy of this assertion found
    // the same fault there.
    const mains = await page.locator("main, [role='main']").count();
    expect(
      mains,
      `${path} renders ${mains} main landmarks; the shell in packages/ui already provides ` +
        "the one, so a page inside it should render a div",
    ).toBe(1);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();

    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}
