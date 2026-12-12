"""M3's Definition of Done, as a gate rather than a claim.

`15_Agent_Implementation_Plan.md:666` states it:

    M3 is complete when ownership and permission negative tests exist for every
    implemented protected resource and the two frontends cannot access each other's
    protected surfaces.

That is a property of the **test suite**, not a deliverable, so "we wrote the
tests" cannot discharge it. This enumerates the protected surface from the built
application and requires each route to be accounted for.

**Why this file is written defensively.** Three gates in this milestone passed
while checking nothing, and each was found by accident rather than by CI:

- the permission gate's route reader returned two routes instead of twenty-two,
  because FastAPI nests included routers behind a private wrapper whose own `path`
  is `None`;
- a frontend storage check built its patterns with `new RegExp` over a template
  literal, where `\\b` is a backspace rather than a word boundary, so every pattern
  matched nothing;
- the traceability gate read one hard-wired plan while a second plan accumulated
  eighty unchecked obligations across nine merged slices.

So every enumeration here has a floor, and every ledger has a guard that plants a
violation and requires detection. A gate over an empty collection is the most
comfortable green there is.

**What this does NOT prove.** It checks that each protected route is *accounted
for* — guarded and covered, or explicitly excused with an owner. It does not read
the tests to judge whether they assert the right thing; `test_permission_guards.py`
and the integration suites do that. And it says nothing about the frontend half of
the DoD, which needs two hostnames and a browser; those obligations are recorded as
pending against a compose-stack run in `test_traceability.py` rather than claimed
here.

Their ids are deliberately not written above. The traceability scanner counts any
obligation id appearing in a test file as coverage, so a docstring explaining that
something is *deferred* would satisfy the gate for it — which is how a comment
saying "we do not use localStorage" once satisfied a check for localStorage. The
ids live in one place, next to their owner.

Covers: TRACE-DOD-001, TRACE-DOD-002, TRACE-QA-001, SEC-CSRF-002, SEED-ACCT-001.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pytest

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
TESTS = REPOSITORY_ROOT / "tests"
QA_DOCUMENT = (
    REPOSITORY_ROOT
    / "Implementation Docs"
    / "06_DevOps_QA_and_Operations"
    / "14_Testing_QA_Acceptance.md"
)

# How each route is authorised. Derived from the source rather than guessed, and
# every entry is a claim the tests below check against the built app.
#
# A route absent from this map fails the gate. That is the whole point: a new
# protected surface has to be classified before it can ship, and the failure names
# it rather than leaving it silently unconsidered.
PUBLIC = "public"
OPERATIONS = "operations-token"
SESSION = "session-only"
OWNERSHIP = "ownership-scoped"
PERMISSION = "permission-guarded"
# One path, two audiences, authorised by different mechanisms. See the note above
# `NEGATIVE_TEST_REQUIRED`: this class owes both negatives, not a choice between them.
DUAL = "ownership-and-permission"

ROUTE_CLASSES: dict[tuple[str, str], str] = {
    ("GET", "/api/v1/health/live"): PUBLIC,
    ("GET", "/api/v1/health/ready"): PUBLIC,
    ("GET", "/api/v1/health/dependencies"): OPERATIONS,
    ("GET", "/api/v1/health/workers"): OPERATIONS,
    ("GET", "/api/v1/meta/release"): PUBLIC,
    ("GET", "/api/v1/operations/background-processing"): OPERATIONS,
    ("GET", "/api/v1/operations/release-evidence"): OPERATIONS,
    ("POST", "/api/v1/center-profile/rename"): OPERATIONS,
    ("POST", "/api/v1/auth/admin/login"): PUBLIC,
    ("POST", "/api/v1/auth/trader/login"): PUBLIC,
    ("POST", "/api/v1/traders/register"): PUBLIC,
    ("GET", "/api/v1/auth/me"): SESSION,
    ("POST", "/api/v1/auth/logout"): SESSION,
    ("POST", "/api/v1/auth/reauthenticate"): SESSION,
    # M0 slice A2, and `SESSION` for a sharper reason than its neighbour above. This route checks a
    # password belonging to somebody other than the caller, so there is no ownership to scope by
    # and no permission the *caller* could hold that would be the right question — a preparer is
    # by definition not entitled to approve. What it requires is a session, so that the context it
    # issues can be bound to one; everything that decides whether the correction may proceed is
    # read from the approver's own roles inside the command.
    ("POST", "/api/v1/auth/admin/approver-reauthenticate"): SESSION,
    # Ownership-scoped, not session-only. Slice 10 classified both `SESSION`, which is
    # the one class carrying no obligation, so the DoD's first clause was discharged
    # for them by a label. Both filter on the caller: `listOwnSessions` selects
    # `column == actor.actor_id` (`app/api/v1/auth.py:726`) and `revokeOwnSession`
    # refuses when `owner != actor.actor_id` (`:777`). Their own operation ids say so.
    ("GET", "/api/v1/auth/sessions"): OWNERSHIP,
    ("POST", "/api/v1/auth/sessions/{session_id}/revoke"): OWNERSHIP,
    # Ownership-scoped for the same reason as those two, and classified so deliberately:
    # the route acts on the caller's own credential and ends the caller's own sessions,
    # and `session-only` is the class that carries no obligation at all. Naming it that
    # would have been the third time the DoD's first clause was discharged by a label.
    ("POST", "/api/v1/auth/change-password"): OWNERSHIP,
    ("GET", "/api/v1/me/trader/profile"): OWNERSHIP,
    ("PATCH", "/api/v1/me/trader/profile"): OWNERSHIP,
    ("POST", "/api/v1/traders/{trader_id}/approve"): PERMISSION,
    ("POST", "/api/v1/traders/{trader_id}/reject"): PERMISSION,
    ("POST", "/api/v1/traders/{trader_id}/suspend"): PERMISSION,
    ("POST", "/api/v1/traders/{trader_id}/reactivate"): PERMISSION,
    # The centre's read surface over the businesses it approves. Guarded on
    # `trader.read`, which no trader holds — a trader resolves no permissions at all,
    # so the audience separation refuses them rather than a filter somebody could
    # write wrongly.
    ("GET", "/api/v1/traders"): PERMISSION,
    ("GET", "/api/v1/traders/{trader_id}"): PERMISSION,
    # Slice 8D. Each on the *canonical* permission the approved catalogue resolves
    # doc 05's `admin_user.*` aliases to, one per action: doc 12:700 forbids merging
    # unrelated high-risk actions into one broad permission, and `declare` on an alias
    # raises rather than granting.
    ("GET", "/api/v1/admin-users"): PERMISSION,
    ("POST", "/api/v1/admin-users"): PERMISSION,
    ("GET", "/api/v1/admin-users/{admin_user_id}"): PERMISSION,
    ("PATCH", "/api/v1/admin-users/{admin_user_id}"): PERMISSION,
    # Slice 8E's three acts on somebody else. Suspension is `user.deactivate` because the
    # catalogue's four canonical codes contain no `user.suspend`, and deactivate is the
    # code that names removal of access; reactivation and the reset are `user.update`,
    # deliberately separate from it — an installation that wants one person able to
    # suspend during an incident without also being able to undo somebody else's
    # suspension can express that, and one broad permission could not.
    ("POST", "/api/v1/admin-users/{admin_user_id}/suspend"): PERMISSION,
    ("POST", "/api/v1/admin-users/{admin_user_id}/reactivate"): PERMISSION,
    ("POST", "/api/v1/admin-users/{admin_user_id}/password-reset"): PERMISSION,
    # Roles. `role.read` and `role.manage` are the catalogue's own codes and document 05
    # agrees with document 12 on both, so no alias resolution is needed here.
    ("GET", "/api/v1/roles"): PERMISSION,
    ("GET", "/api/v1/roles/{role_id}"): PERMISSION,
    ("PUT", "/api/v1/roles/{role_id}/permissions"): PERMISSION,
    # M4 slice 2. PERMISSION rather than OWNERSHIP: an upload creates a file that nobody
    # owns yet, so there is no existing resource whose owner could be compared against
    # the actor. Ownership starts to matter at download, which is slice 5 and arrives
    # with its own resolver and its own negative tests.
    ("POST", "/api/v1/files"): PERMISSION,
    # M4 slice 5. OWNERSHIP rather than PERMISSION, and the distinction is the slice: the
    # permission says an actor may download *some* file, and the ownership resolver says
    # whether they may have *this* one. A file the actor may not reach answers exactly as
    # a missing one does, so the negative test asserts indistinguishability rather than a
    # 403 — a 403 would confirm the id is real.
    ("GET", "/api/v1/files/{file_id}"): OWNERSHIP,
    ("GET", "/api/v1/files/{file_id}/download"): OWNERSHIP,
    ("GET", "/api/v1/files/{file_id}/preview"): OWNERSHIP,
    # M8 slice 5. `OWNERSHIP`, matching its sibling above rather than the permission the route also
    # carries: both go through `_authorized_file`, which reports a file the actor may not reach
    # exactly as one that does not exist. A page of a file is not a different resource from the
    # file, so a page URL must not become a way to learn that an id is real — the guessable-URL half
    # of the milestone's preview security requirement, named in the test that discharges it rather
    # than here, because an id written in this map counts as this file claiming it.
    ("GET", "/api/v1/files/{file_id}/pages/{page_number}/preview"): OWNERSHIP,
    # M4 slice 8. PERMISSION rather than OWNERSHIP: bank configuration is centre-wide and
    # belongs to no trader, so there is no owner to compare an actor against. A trader
    # session is refused at the audience boundary before any of this is reached.
    ("GET", "/api/v1/bank-profiles"): PERMISSION,
    # M0 slice B. The read that made activation reachable: nothing returned a profile's versions,
    # so the only `version_id` obtainable was the one the profile create had just answered with.
    # `PERMISSION` like its neighbours — a bank's configuration is internal and has no owning
    # trader to scope by.
    ("GET", "/api/v1/bank-profiles/{profile_id}"): PERMISSION,
    ("POST", "/api/v1/bank-profiles"): PERMISSION,
    ("GET", "/api/v1/bank-accounts"): PERMISSION,
    ("POST", "/api/v1/bank-accounts"): PERMISSION,
    # M4 slice 9. Guarded by `bank_profile.activate_version`, which exists and is granted
    # to no role — so this route denies every caller today, deliberately
    # (DOC-CONFLICT-045). Its negative test is the one that must be *rewritten* rather
    # than deleted when the owner approves the grant.
    ("POST", "/api/v1/bank-profile-versions/{version_id}/activate"): PERMISSION,
    # M5 slice 2, and the first routes of either milestone that are genuinely both.
    # A trader reaches their own address book by ownership and holds no permission at
    # all; internal staff reach it by `beneficiary.*` and own nothing. One path, two
    # mechanisms — so `owned_or_permitted` is a dependency rather than an in-handler
    # check, which is what keeps `test_permission_guards.py` able to see the permission.
    ("GET", "/api/v1/beneficiaries"): DUAL,
    ("POST", "/api/v1/beneficiaries"): DUAL,
    ("GET", "/api/v1/beneficiaries/{beneficiary_id}"): DUAL,
    ("PATCH", "/api/v1/beneficiaries/{beneficiary_id}"): DUAL,
    ("POST", "/api/v1/beneficiaries/{beneficiary_id}/deactivate"): DUAL,
    # M5 slice 3, DUAL for the same reason as the beneficiary routes: a trader
    # reaches their own requests by ownership and holds no permission at all,
    # while internal staff reach them by `payment_request.*` and own nothing.
    ("POST", "/api/v1/payment-requests"): DUAL,
    # M6 slice 1. `PERMISSION`: a proposed bank file has no trader audience, so there is no
    # ownership scope to filter and no ownership negative to owe. Guarded by
    # `payment_batch.read` rather than `.create`, because a route that writes nothing must not
    # require the grant that authorises writing — G-2 in the M6 plan.
    ("POST", "/api/v1/payment-batches/preview"): PERMISSION,
    # M6 slice 2, `PERMISSION` for the same reason and one more. A batch has no trader at all:
    # it is a file the centre sends to a bank and its rows belong to many traders at once, so
    # `owned_or_permitted` would have nothing to scope on and `scoped()` — which takes the actor
    # precisely so a route cannot invent a filter — has no column to take. The guard is the
    # permission, and `permission_catalog.yaml:459-462` gives neither `payment_batch.read` nor
    # `.create` to any trader role.
    #
    # The create declares `payment_batch.create` and the two reads declare `payment_batch.read`.
    # That split is `SEC-BATCH-002`, and it is asserted on the declarations rather than through
    # a caller — the M6 slice 1 negative control proved a behavioural test cannot tell the two
    # apart, because the seed grants `accountant` both.
    ("POST", "/api/v1/payment-batches"): PERMISSION,
    ("GET", "/api/v1/payment-batches"): PERMISSION,
    ("GET", "/api/v1/payment-batches/{batch_id}"): PERMISSION,
    # M6 slice 3. `PERMISSION` for the same reason, and with its own grant:
    # `payment_batch_version.finalize`, which no trader role holds.
    ("POST", "/api/v1/payment-batches/{batch_id}/versions/{version_id}/finalize"): PERMISSION,
    # M6 slice 4. `PERMISSION` for the same reason as the rest of the family: a batch
    # has no trader, so there is no ownership scope to filter.
    ("POST", "/api/v1/payment-batches/{batch_id}/versions"): PERMISSION,
    ("POST", "/api/v1/payment-batches/{batch_id}/cancel"): PERMISSION,
    # M7 slice 1. `PERMISSION` for the same reason again — a batch has no trader — but the
    # grants are the first manager-only ones on this surface, and that is deliberate:
    # `FINANCIAL_INTEGRITY_BASELINE.md` §5 requires the approver to differ from the finalizer,
    # and a shared grant would make the two indistinguishable at the routing layer before any
    # comparison of actors could run.
    (
        "GET",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/approval-view",
    ): PERMISSION,
    ("POST", "/api/v1/payment-batches/{batch_id}/versions/{version_id}/approve"): PERMISSION,
    ("POST", "/api/v1/payment-batches/{batch_id}/versions/{version_id}/reject"): PERMISSION,
    # M7 slice 2. `PERMISSION` again, and the file it produces is *not* reachable through the
    # generic file surface: `bank_export` has no ownership resolver, and `may_access` returns
    # `False` for a category with none. The export's own download route is slice 4's.
    (
        "POST",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/exports/preview",
    ): PERMISSION,
    # M7 slice 3, and its own grant for the reason the batch family keeps repeating: the actor
    # recorded by one command is the actor a later guard compares against.
    (
        "POST",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/exports/final",
    ): PERMISSION,
    # M7 slice 4. `PERMISSION` for the same reason as the rest of the family — an export has no
    # trader, so there is no ownership scope. The download is the one that matters: the file is a
    # list of every payment the centre is making, and `bank_export.download` is what stands
    # between it and anybody holding a session.
    ("GET", "/api/v1/bank-exports/{export_id}"): PERMISSION,
    ("GET", "/api/v1/bank-exports/{export_id}/download"): PERMISSION,
    ("POST", "/api/v1/bank-exports/{export_id}/mark-sent-to-bank"): PERMISSION,
    # M8 slice 1. `PERMISSION` throughout, and there is no `DUAL` candidate among them: a bundle
    # is what a bank returned about the centre's own payments, so it has no owning trader to scope
    # by. `15_Agent_Implementation_Plan.md:1069` lists "trader cannot access bundle or internal
    # segment" among the milestone's own tests, which is this classification stated as a behaviour.
    ("POST", "/api/v1/bank-result-bundles"): PERMISSION,
    ("GET", "/api/v1/bank-result-bundles"): PERMISSION,
    ("GET", "/api/v1/bank-result-bundles/{bundle_id}"): PERMISSION,
    ("POST", "/api/v1/bank-result-bundles/{bundle_id}/batch-links"): PERMISSION,
    ("POST", "/api/v1/bank-result-bundles/{bundle_id}/close"): PERMISSION,
    # M8 slice 2. `PERMISSION` for the same reason as the bundle family: evidence about the
    # centre's own payments has no owning trader to scope by.
    (
        "POST",
        "/api/v1/bank-result-bundles/{bundle_id}/receipt-segments/external",
    ): PERMISSION,
    # M8 slice 4. `PERMISSION` for its sibling's reason, and this is the one segment route whose
    # permission `command_catalog.yaml:277` actually describes.
    (
        "POST",
        "/api/v1/bank-result-bundles/{bundle_id}/receipt-segments/crop",
    ): PERMISSION,
    ("GET", "/api/v1/receipt-segments/{segment_id}"): PERMISSION,
    # M0 slice A2. The list M8 never published — `getReceiptSegment` could read one segment by an
    # id that no read returned, and the bundle detail gave three counts of rows nobody could then
    # reach. `PERMISSION` like every other segment route: evidence is internal work with no owning
    # trader to scope by, and `receipt_segment.read` is the grant that decides it.
    (
        "GET",
        "/api/v1/bank-result-bundles/{bundle_id}/receipt-segments",
    ): PERMISSION,
    # M8 slice 3. Six routes, three permissions: the catalogue has no `.start` and no `.cancel`, so
    # `start` takes `manual_review.assign` and `cancel` takes `.resolve`. `PERMISSION` throughout —
    # a queue item is internal work and has no owning trader to scope by.
    ("GET", "/api/v1/manual-review-tasks"): PERMISSION,
    ("GET", "/api/v1/manual-review-tasks/{task_id}"): PERMISSION,
    ("POST", "/api/v1/manual-review-tasks/{task_id}/assign"): PERMISSION,
    ("POST", "/api/v1/manual-review-tasks/{task_id}/start"): PERMISSION,
    ("POST", "/api/v1/manual-review-tasks/{task_id}/resolve"): PERMISSION,
    ("POST", "/api/v1/manual-review-tasks/{task_id}/cancel"): PERMISSION,
    # M9 slice 1. Four routes, two permissions: the catalogue approves `matching_candidate.create`
    # and `.review` and has no `.accept`, `.reject` or `.read`, so both decisions and the list take
    # `.review`. `PERMISSION` throughout — a candidate is a suggestion about the centre's own
    # payment, and like the evidence it points at it has no owning trader to scope by.
    (
        "POST",
        "/api/v1/receipt-segments/{segment_id}/matching-candidates",
    ): PERMISSION,
    (
        "GET",
        "/api/v1/receipt-segments/{segment_id}/matching-candidates",
    ): PERMISSION,
    (
        "POST",
        "/api/v1/matching-candidates/{candidate_id}/accept-for-confirmation",
    ): PERMISSION,
    ("POST", "/api/v1/matching-candidates/{candidate_id}/reject"): PERMISSION,
    # M9 slice 2. Three routes, three permissions — `evidence_link.confirm`, `.replace` and
    # `.revoke`, all seeded to `accountant` alone. `PERMISSION` for the same reason as the
    # candidate and segment families: evidence about the centre's own payments has no owning
    # trader to scope by.
    # M0 slice A2. The read that made a publication's `primary_evidence_link_id` resolvable; this
    # surface was three POSTs, so a screen holding that id could turn it into nothing.
    ("GET", "/api/v1/evidence-links/{link_id}"): PERMISSION,
    # M0 slice C. The list, keyed on an attempt. `confirm-paid` has accepted a
    # `primary_evidence_link_id` since M9 and nothing enumerated an attempt's links, so the
    # confirmation screen could only ever offer the reason evidence was unavailable.
    ("GET", "/api/v1/evidence-links"): PERMISSION,
    ("POST", "/api/v1/evidence-links"): PERMISSION,
    ("POST", "/api/v1/evidence-links/{link_id}/replace"): PERMISSION,
    ("POST", "/api/v1/evidence-links/{link_id}/void"): PERMISSION,
    # M9 slices 3 and 4. Two routes, two permissions — the catalogue separates confirming paid
    # from confirming failed, and this keeps them separate. `PERMISSION` rather than `DUAL`: an
    # attempt belongs to the centre's payment run, and a trader never confirms a bank result.
    ("POST", "/api/v1/payment-attempts/{attempt_id}/confirm-paid"): PERMISSION,
    ("POST", "/api/v1/payment-attempts/{attempt_id}/confirm-failed"): PERMISSION,
    # M9 slice 3B. Both take `payment_attempt.create_retry`: the catalogue has no
    # `mark_retry_required`, and deciding a retry is needed is the same authority as making one.
    ("POST", "/api/v1/payment-attempts/{attempt_id}/mark-retry-required"): PERMISSION,
    ("POST", "/api/v1/payment-attempts/{attempt_id}/retry"): PERMISSION,
    # M9 slice 5. `PERMISSION` rather than `DUAL`, and the distinction matters here more than
    # anywhere: these two routes are how a result *becomes* trader-visible, and a trader has no
    # part in deciding that. What a trader may reach is slice 6's read, under `/me/trader`.
    ("POST", "/api/v1/payment-requests/{request_id}/publications/preview"): PERMISSION,
    ("POST", "/api/v1/payment-requests/{request_id}/publications"): PERMISSION,
    # M9 slice 6. The internal reads take `payment_publication.preview` — reading what was
    # published is weaker than publishing it, and the accountant holds both.
    ("GET", "/api/v1/payment-requests/{request_id}/publications"): PERMISSION,
    ("GET", "/api/v1/payment-requests/{request_id}/publications/current"): PERMISSION,
    # M9 slice 7B. `payment_publication.correct`, which POL-002 keeps at `default_roles: []` — an
    # administrator assigns it. Still `PERMISSION`: the separation of preparer from approver is
    # enforced on the two identifiers inside the command, because a control that could be
    # configured off by granting one person both permissions is not the control POL-002 approved.
    ("POST", "/api/v1/payment-requests/{request_id}/publications/corrections"): PERMISSION,
    # The trader's three, and `OWNERSHIP` rather than `PERMISSION` is the whole point:
    # `04_Database_Schema.md:405` gives a trader session no grants at all, so a route-level
    # `requires(...)` would deny the only audience these have. The catalogue's permission name is
    # still carried in the guard closure so `test_permission_guards.py` can see it — the shape M5
    # established for `payment_requests.py`.
    ("GET", "/api/v1/me/trader/payment-requests/{request_id}/publication"): OWNERSHIP,
    (
        "POST",
        "/api/v1/me/trader/payment-requests/{request_id}/acknowledge-result",
    ): OWNERSHIP,
    ("POST", "/api/v1/me/trader/payment-requests/{request_id}/dispute-result"): OWNERSHIP,
    # M10 slice 1. Four of §21.1's eight routes. `DUAL` for the four a trader touches — a trader
    # session holds no permission at all, so ownership does the work while the closure carries the
    # catalogued name for `test_permission_guards.py` to see.
    ("POST", "/api/v1/gold-sale-orders"): DUAL,
    ("GET", "/api/v1/gold-sale-orders"): DUAL,
    ("GET", "/api/v1/gold-sale-orders/{order_id}"): DUAL,
    # M11 Screens slice 7. Ownership-scoped by the same `require_owned` on the same row as
    # the read above, and guarded by the same grant — so `DUAL` for the same reason, and its
    # negatives are the same two tests rather than a second pair about one guard.
    ("GET", "/api/v1/gold-sale-orders/{order_id}/dispatches"): DUAL,
    ("POST", "/api/v1/gold-sale-orders/{order_id}/submit"): DUAL,
    # Pricing is internal only: `20260801_0008:228` gives `gold_sale.price` to the accountant
    # alone, and a trader pricing their own order is what the separation exists to prevent.
    ("POST", "/api/v1/gold-sale-orders/{order_id}/pricing-versions"): PERMISSION,
    # M10 slice 2. `DUAL` because the closure carries both names, but the route refuses an
    # internal caller outright: "the centre says the trader paid" is a different claim from "the
    # trader says so", and an audit trail must not blur the two.
    ("POST", "/api/v1/gold-sale-orders/{order_id}/incoming-payment-receipts"): DUAL,
    # M10 slice 3. `PERMISSION` throughout, and the reason is the opposite of the row above: a
    # statement is the centre's own record of what a bank says, not anybody's property, so there is
    # no ownership question to answer. `permission_catalog.yaml` gives `bank_statement.upload` and
    # `bank_statement.import` to the accountant and `bank_statement.read` to the accountant and the
    # manager, and gives a trader none of the three.
    ("POST", "/api/v1/bank-statements"): PERMISSION,
    ("GET", "/api/v1/bank-statements"): PERMISSION,
    ("GET", "/api/v1/bank-statements/{statement_id}"): PERMISSION,
    ("POST", "/api/v1/bank-statements/{statement_id}/import-runs"): PERMISSION,
    ("GET", "/api/v1/bank-statements/{statement_id}/import-runs"): PERMISSION,
    # M10 slice 5. `PERMISSION` throughout, for the same reason as the statements above: which bank
    # row proves a claim is the centre's judgement, not the trader's property. A trader may say
    # they paid — slice 2 — and holds neither `incoming_payment.match` nor `incoming_receipt.read`.
    ("POST", "/api/v1/incoming-payment-receipts/{receipt_id}/matches"): PERMISSION,
    ("GET", "/api/v1/incoming-payment-receipts/{receipt_id}/matches"): PERMISSION,
    # M11 Screens slice 6. The two reads the confirm and reject commands always presupposed, both
    # on `incoming_receipt.read` — the same grant the matches list beside them uses, and a
    # different authority from `incoming_payment.confirm`. `PERMISSION` rather than `DUAL`: a
    # trader may claim they paid and may not read the centre's review of that claim, so there is
    # no ownership scope here to filter and no ownership negative to owe.
    ("GET", "/api/v1/incoming-payment-receipts/{receipt_id}"): PERMISSION,
    ("GET", "/api/v1/incoming-payment-receipts/{receipt_id}/matches/{match_id}"): PERMISSION,
    (
        "POST",
        "/api/v1/incoming-payment-receipts/{receipt_id}/matches/{match_id}/reject",
    ): PERMISSION,
    # M10 slice 6. A different permission from the three above — `incoming_payment.confirm`, which
    # `permission_catalog.yaml` separates from `.match` and gives the manager a different
    # conditional on. Still `PERMISSION`: deciding that money arrived is the centre's act.
    ("POST", "/api/v1/incoming-payment-receipts/{receipt_id}/confirm"): PERMISSION,
    # M10 slice 7. `gold_sale.dispatch`, held by `warehouse_operator` alone. A trader whose gold it
    # is holds nothing here: dispatching is the centre recording that it released metal.
    ("POST", "/api/v1/gold-sale-orders/{order_id}/dispatches"): PERMISSION,
    # M10 slice 8. The acknowledgement is `DUAL` because it is the *trader's* assertion — the same
    # shape as create, submit and the payment receipt — while closing is the centre saying the
    # business is finished, which `gold_sale.review` authorises.
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/dispatches/{dispatch_id}/acknowledge",
    ): DUAL,
    ("POST", "/api/v1/gold-sale-orders/{order_id}/close"): PERMISSION,
    # M11 slice 1. `OWNERSHIP` and not `DUAL`, which is the substantive claim in this block.
    #
    # These are the first routes both audiences reach *by the same mechanism*. Everywhere else a
    # shared path is `DUAL` because a trader arrives by ownership and staff arrive by a granted
    # permission; here `permission_catalog.yaml` has no notification permission at all, so an admin
    # reading their own notifications is doing exactly what a trader does — reading rows that name
    # them in `recipient_actor_id`. Classifying them `DUAL` would demand a permission negative for
    # a permission that does not exist, and a test asserting a refusal that no code path produces
    # proves nothing. That is the same argument this file already makes for the profile routes.
    #
    # The ownership negative is owed once and written for both audiences, because the scope column
    # is the same one in both cases.
    # M11 slice 2. `PERMISSION`, and the classification is the same argument the accountant's
    # three made in M5 slice 7: this queue has no trader audience at all. `payment_request.read`
    # goes to `accountant, manager, business_admin, read_only_auditor` and no trader role holds it,
    # so there is no ownership scope to filter and no ownership negative to owe. A trader's own
    # requests are `GET /payment-requests`, which is `DUAL` and does scope.
    ("GET", "/api/v1/queues/new-requests"): PERMISSION,
    # M11 slice 3, the other ten. All `PERMISSION` and all for the same reason: §19.2's accountant
    # queues are the centre's internal work surface, and every grant behind them
    # (`payment_request.read`, `payment_batch.read`, `bank_export.read`, `payment_attempt.read`,
    # `bank_result_bundle.read`, `incoming_payment.match`, `manual_review.read`) goes to internal
    # roles only. No trader holds any of them, so there is no ownership scope to filter and no
    # ownership negative to owe — the argument M5 slice 7 made for the accountant's three.
    ("GET", "/api/v1/queues/correction-responses"): PERMISSION,
    ("GET", "/api/v1/queues/eligible-for-batching"): PERMISSION,
    ("GET", "/api/v1/queues/draft-invalid-batch-versions"): PERMISSION,
    ("GET", "/api/v1/queues/approved-exports-awaiting-send"): PERMISSION,
    ("GET", "/api/v1/queues/sent-attempts-awaiting-result"): PERMISSION,
    ("GET", "/api/v1/queues/unresolved-bundles-segments"): PERMISSION,
    ("GET", "/api/v1/queues/failed-partial-retry-payments"): PERMISSION,
    ("GET", "/api/v1/queues/incoming-receipts-requiring-review"): PERMISSION,
    ("GET", "/api/v1/queues/trader-disputes"): PERMISSION,
    ("GET", "/api/v1/queues/reconciliation-tasks"): PERMISSION,
    # M11 slice 4. `PERMISSION` for the same reason as the accountant's eleven, and the warehouse
    # three turn on a deliberate grant choice: `gold_sale.dispatch` is the warehouse operator's
    # alone, where `gold_sale.read` would have included `trader_owner` and made these `DUAL`.
    ("GET", "/api/v1/queues/batch-versions-awaiting-approval"): PERMISSION,
    ("GET", "/api/v1/queues/orders-ready-for-dispatch"): PERMISSION,
    ("GET", "/api/v1/queues/blocked-dispatches"): PERMISSION,
    ("GET", "/api/v1/queues/receipt-confirmation-work"): PERMISSION,
    # M11 slice 5. `file.quarantine_review` is `technical_admin`'s alone, and its catalogue row
    # carries `financial_content_access_is_not_implied` — the grant itself says what §19 `:1298`'s
    # last rule says. No trader audience, so `PERMISSION` rather than `DUAL`.
    ("GET", "/api/v1/queues/quarantined-files-exports"): PERMISSION,
    # M11 slice 7. `report.read`, which four internal roles hold and no trader does. The route
    # consults a *second* permission per queue when building the summary, but the class here is
    # about what guards the route, and that is one grant.
    # M11 Screens slice 4. `payment_attempt.read`, and the classification is the interesting part:
    # `20260801_0008:313` gives that grant to `manager` and gives it neither confirmation
    # permission, so reading an attempt and confirming one are genuinely separate authorities —
    # which is what the four POST routes' own negatives already rely on. `PERMISSION`, and it owes
    # a negative naming a caller who holds nothing.
    ("GET", "/api/v1/payment-attempts/{attempt_id}"): PERMISSION,
    # M0 slice E. §17.1's list, under the same grant as the read above — and it owes its **own**
    # negative rather than inheriting that one's. A leaky list fails differently from a leaky read:
    # the detail route discloses one attempt to a caller who already had its id, and this one would
    # hand over every attempt in the centre to a caller who had nothing.
    ("GET", "/api/v1/payment-attempts"): PERMISSION,
    ("GET", "/api/v1/reports/queue-summary"): PERMISSION,
    # M11 Screens slice 2, the queue index. `PERMISSION` although the route declares none, and
    # the classification is the point rather than a formality: what a caller receives is decided
    # entirely by which queue grants they hold, so the class that describes it is the one that
    # owes a permission negative.
    #
    # **`SESSION` would have been the label-shaped answer** — it is the one class carrying no
    # obligation, and this project has already discharged the DoD's first clause by choosing it
    # three times (see `/auth/sessions` and `/auth/change-password` above). A session is what the
    # index requires to *answer*; grants are what decide *what it says*. The second is the claim
    # worth a test.
    ("GET", "/api/v1/queues"): PERMISSION,
    ("GET", "/api/v1/notifications"): OWNERSHIP,
    ("POST", "/api/v1/notifications/{notification_id}/mark-read"): OWNERSHIP,
    ("POST", "/api/v1/notifications/mark-all-read"): OWNERSHIP,
    # M9 slice 5B. Ownership resolved through the publication's *request*: a file id is the wrong
    # thing to authorise against, because `file_objects` has no trader column and the card is a
    # derivation that inherits its visibility.
    ("GET", "/api/v1/me/trader/publications/{publication_id}/share-file"): OWNERSHIP,
    # M5 slice 8. The two reads the screens need, and which nothing had built: eleven
    # published operations and only the revision history read. Both are `DUAL` — a trader
    # sees their own through `scoped()`, an accountant sees the queue through
    # `payment_request.read`.
    ("GET", "/api/v1/payment-requests"): DUAL,
    ("GET", "/api/v1/payment-requests/{payment_request_id}"): DUAL,
    ("POST", "/api/v1/payment-requests/{payment_request_id}/cancel"): DUAL,
    # M5 slice 5. The correction path, DUAL for the same reason as the rest of
    # this family. The GET is here too: a revision history is where "Admin response
    # accidentally includes unrelated trader data" would show up, and that is one
    # of the seven mandatory IDOR cases.
    ("POST", "/api/v1/payment-requests/{payment_request_id}/revisions"): DUAL,
    ("GET", "/api/v1/payment-requests/{payment_request_id}/revisions"): DUAL,
    # M5 slice 6. Submission.
    ("POST", "/api/v1/payment-requests/{payment_request_id}/submit"): DUAL,
    # M5 slice 7. `PERMISSION`, not `DUAL`: the accountant's three have no trader
    # audience at all, so there is no ownership scope to filter and no ownership negative
    # to owe. Classifying them `DUAL` would demand a test proving a trader is refused by
    # ownership, and the truth is that a trader is refused by never holding the
    # permission — which is the permission negative, not the ownership one.
    ("POST", "/api/v1/payment-requests/{payment_request_id}/start-review"): PERMISSION,
    (
        "POST",
        "/api/v1/payment-requests/{payment_request_id}/request-correction",
    ): PERMISSION,
    (
        "POST",
        "/api/v1/payment-requests/{payment_request_id}/mark-eligible-for-batching",
    ): PERMISSION,
    # PUBLIC by necessity rather than by choice, which is why it is not SESSION: an
    # account in `recovery_required` is refused every action except recovery, so it holds
    # no session to classify. The temporary credential an administrator set is what stands
    # in, together with a rate limit on both axes.
    ("POST", "/api/v1/auth/admin/recover-password"): PUBLIC,
    # Trader password recovery. The two trader routes are PUBLIC for the same reason: the
    # person asking cannot sign in, and the person completing it is in `recovery_required`.
    # The request reveals nothing and changes no credential; the completion is proven by the
    # temporary password the centre set. Both are rate-limited on both axes. The centre's
    # three are PERMISSION: no trader resolves `trader.read` or `trader.suspend`.
    ("POST", "/api/v1/auth/trader/recovery-requests"): PUBLIC,
    ("POST", "/api/v1/auth/trader/recover-password"): PUBLIC,
    ("GET", "/api/v1/trader-password-recovery"): PERMISSION,
    ("GET", "/api/v1/trader-password-recovery/{trader_user_id}"): PERMISSION,
    ("POST", "/api/v1/trader-password-recovery/{trader_user_id}/password-reset"): PERMISSION,
    ("POST", "/api/v1/trader-password-recovery/{trader_user_id}/dismiss"): PERMISSION,
    # FastAPI's own, absent in production — `test_openapi_contract.py` asserts they
    # 404 there. Listed rather than filtered by pattern, because a filter would also
    # hide a real route somebody named `/docs`.
    ("GET", "/api/v1/openapi.json"): PUBLIC,
    ("GET", "/api/v1/docs"): PUBLIC,
}

# Classes that require a negative test, and what kind. The DoD names two kinds, so
# these are the two that carry an obligation; PUBLIC and OPERATIONS carry their own
# checks elsewhere and are not what the sentence is about.
#
# WHICH READING THIS ENFORCES, recorded because two documents disagree and this gate
# silently chose one.
#
# `15_Agent_Implementation_Plan.md:666` says "ownership **and** permission negative
# tests exist for every implemented protected resource", and this plan's slice 10 reads
# that as "for each require **both**" (`M3_IMPLEMENTATION_PLAN.md:852-854`). Taken
# literally, the four decision routes would also owe ownership negatives and the two
# profile routes would also owe permission negatives: twelve obligations, not six.
#
# This mapping enforces the narrower reading — **one obligation per route, from the
# class that actually guards it** — and the reason is that the wider one asks for tests
# that cannot be written as stated. `POST /traders/{id}/approve` has no ownership
# dimension: an admin does not own a trader, so an "ownership negative" for it would
# have to invent a relationship the schema does not have, and a test asserting a
# refusal that no code path produces proves nothing about ownership. Likewise the
# profile routes declare no permission, because trader access is ownership-scoped
# rather than granted through `admin_user_roles`.
#
# So the sentence's "and" is read as spanning the *set of resources* rather than
# applying both kinds to each one. That is a defensible reading and it is not the only
# one, which is exactly why it is written here instead of being left implicit: until
# the owner records a choice, "the DoD gate is green" and "the DoD is met" are
# different statements, and this comment is what keeps the difference visible.
#
# M5 slice 2 narrows the exception rather than the rule. The beneficiary routes are
# the first that serve **both** audiences on one path: a trader reaches them by
# ownership, internal staff by permission, and both negatives are writable — a
# trader may be handed another trader's beneficiary id, and an admin may hold a
# session without `beneficiary.read`. The argument above for the narrower reading
# was that the wider one demands tests that cannot be written; where they can, it
# does not apply. So `DUAL` owes both, and the values here are tuples so a class can
# carry more than one obligation instead of the map silently permitting only one.
NEGATIVE_TEST_REQUIRED: dict[str, tuple[str, ...]] = {
    OWNERSHIP: ("ownership",),
    PERMISSION: ("permission",),
    DUAL: ("ownership", "permission"),
}

# The negative test that discharges each obligation, by (method, path, kind). Every
# entry names a test that must exist; `test_every_claimed_test_exists` fails on one
# that does not, so a citation pointing at nothing is louder than a missing citation.
NEGATIVE_COVERAGE: dict[tuple[str, str, str], str] = {
    ("GET", "/api/v1/me/trader/profile", "ownership"): ("test_a_trader_sees_only_its_own_business"),
    ("PATCH", "/api/v1/me/trader/profile", "ownership"): (
        "test_there_is_no_field_in_which_to_submit_another_traders_id"
    ),
    ("POST", "/api/v1/traders/{trader_id}/approve", "permission"): (
        "test_an_authenticated_admin_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/traders/{trader_id}/reject", "permission"): (
        "test_rejecting_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/traders/{trader_id}/suspend", "permission"): (
        "test_suspending_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/traders/{trader_id}/reactivate", "permission"): (
        "test_reactivating_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/auth/sessions", "ownership"): (
        "test_the_session_routes_are_scoped_to_the_caller"
    ),
    ("POST", "/api/v1/auth/sessions/{session_id}/revoke", "ownership"): (
        "test_the_session_routes_are_scoped_to_the_caller"
    ),
    ("POST", "/api/v1/auth/change-password", "ownership"): (
        "test_a_password_change_touches_only_the_callers_own_sessions"
    ),
    # One parametrised test covers all four, and the parametrisation itself is guarded:
    # `test_the_denial_parametrisation_covers_every_admin_user_route` fails if the list
    # shrinks, which is how a parametrised negative quietly stops covering a route.
    ("GET", "/api/v1/admin-users", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/admin-users", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/admin-users/{admin_user_id}", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("PATCH", "/api/v1/admin-users/{admin_user_id}", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/traders", "permission"): (
        "test_reading_traders_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/traders/{trader_id}", "permission"): (
        "test_reading_traders_without_the_permission_is_refused"
    ),
    # Slice 8E's three, covered by the same parametrised denial as the four above — and
    # covered honestly, because that parametrisation is guarded against the *published
    # contract*. Adding these routes is what made `test_the_denial_parametrisation_covers_
    # every_admin_user_route` fail, which is exactly the design: a new route with no
    # denial case cannot reach this ledger without somebody noticing.
    ("POST", "/api/v1/admin-users/{admin_user_id}/suspend", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/admin-users/{admin_user_id}/reactivate", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/admin-users/{admin_user_id}/password-reset", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/trader-password-recovery", "permission"): (
        "test_reading_the_queue_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/trader-password-recovery/{trader_user_id}", "permission"): (
        "test_reading_one_request_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/trader-password-recovery/{trader_user_id}/password-reset", "permission"): (
        "test_resetting_a_trader_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/trader-password-recovery/{trader_user_id}/dismiss", "permission"): (
        "test_dismissing_a_request_without_the_permission_is_refused"
    ),
    # The role surface, parametrised over the three routes and guarded against the
    # published contract the same way. The unprivileged caller is `accountant`, which the
    # seed grants neither `role.read` nor `role.manage` — chosen rather than invented, so
    # the denial proves the seeded catalogue withholds the permission.
    #
    # Naming `test_a_reader_cannot_change_a_role` here instead would have been wrong and
    # was the first thing written: that test signs in as `manager`, which *holds*
    # `role.read`, so it proves the two GETs succeed. It would have discharged two
    # obligations with a test asserting their opposite. It stays as the other half —
    # holding the read and being refused the write is what proves the two are separate.
    ("GET", "/api/v1/roles", "permission"): "test_an_admin_without_the_permission_is_refused",
    ("GET", "/api/v1/roles/{role_id}", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("PUT", "/api/v1/roles/{role_id}/permissions", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    # M4 slice 2. The privileged/unprivileged pair is inverted from every entry above:
    # `file.upload` is held by accountant, trader_owner and warehouse_operator and *not*
    # by business_admin, which holds all four `user.*` permissions. So the account that
    # is privileged everywhere else in this ledger is the unauthorised one here, which is
    # what makes the denial about `file.upload` rather than about being signed in.
    ("POST", "/api/v1/files", "permission"): (
        "test_an_authenticated_actor_without_the_permission_is_denied"
    ),
    ("GET", "/api/v1/files/{file_id}", "ownership"): (
        "test_an_unreachable_file_answers_exactly_like_a_missing_one"
    ),
    ("GET", "/api/v1/files/{file_id}/download", "ownership"): (
        "test_staff_without_the_sensitive_grant_cannot_reach_a_bundle_either"
    ),
    ("GET", "/api/v1/files/{file_id}/preview", "ownership"): (
        "test_a_trader_cannot_reach_an_internal_bank_bundle"
    ),
    ("GET", "/api/v1/files/{file_id}/pages/{page_number}/preview", "ownership"): (
        "test_a_trader_cannot_reach_an_internal_bank_bundle"
    ),
    ("GET", "/api/v1/bank-profiles", "permission"): (
        "test_an_actor_without_the_bank_permission_is_denied"
    ),
    # M0 slice B. The same test, which that slice made able to answer for a read at all: every
    # account the fixture had held `bank_profile.read`, so the reads were only ever shown to
    # *admit*. `warehouse_operator` is the negative, and the test now sweeps every bank
    # configuration read the contract publishes rather than naming two by hand.
    ("GET", "/api/v1/bank-profiles/{profile_id}", "permission"): (
        "test_an_actor_without_the_bank_permission_is_denied"
    ),
    ("POST", "/api/v1/bank-profiles", "permission"): (
        "test_an_actor_without_the_bank_permission_is_denied"
    ),
    ("GET", "/api/v1/bank-accounts", "permission"): (
        "test_an_actor_without_the_bank_permission_is_denied"
    ),
    ("POST", "/api/v1/bank-accounts", "permission"): (
        "test_an_actor_without_the_bank_permission_is_denied"
    ),
    ("POST", "/api/v1/bank-profile-versions/{version_id}/activate", "permission"): (
        "test_only_the_business_admin_may_activate_a_version"
    ),
    # M5 slice 2. Ten entries because five routes are `DUAL` and each owes both.
    #
    # The two kinds answer differently on purpose and the tests assert the
    # difference: a trader gets `404` for another trader's beneficiary, because a
    # `403` would confirm the id is real; an internal caller gets `403`, because
    # they already know the resource class exists and are being told they lack a
    # grant rather than sent hunting for a typo.
    ("GET", "/api/v1/beneficiaries", "ownership"): (
        "test_a_trader_reads_only_its_own_beneficiaries"
    ),
    ("GET", "/api/v1/beneficiaries", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("POST", "/api/v1/beneficiaries", "ownership"): (
        "test_another_traders_beneficiary_does_not_produce_a_warning"
    ),
    ("POST", "/api/v1/beneficiaries", "permission"): (
        "test_an_admin_without_the_permission_is_refused"
    ),
    ("GET", "/api/v1/beneficiaries/{beneficiary_id}", "ownership"): (
        "test_a_missing_id_and_another_traders_id_are_indistinguishable"
    ),
    ("GET", "/api/v1/beneficiaries/{beneficiary_id}", "permission"): (
        "test_an_admin_without_the_permission_is_refused_on_one_beneficiary"
    ),
    ("PATCH", "/api/v1/beneficiaries/{beneficiary_id}", "ownership"): (
        "test_a_trader_cannot_patch_another_traders_beneficiary"
    ),
    ("PATCH", "/api/v1/beneficiaries/{beneficiary_id}", "permission"): (
        "test_an_admin_without_the_permission_is_refused_on_one_beneficiary"
    ),
    ("POST", "/api/v1/beneficiaries/{beneficiary_id}/deactivate", "ownership"): (
        "test_a_trader_cannot_patch_another_traders_beneficiary"
    ),
    ("POST", "/api/v1/beneficiaries/{beneficiary_id}/deactivate", "permission"): (
        "test_an_admin_without_the_permission_is_refused_on_one_beneficiary"
    ),
    # M5 slice 3. Four entries, because two DUAL routes owe both kinds.
    ("POST", "/api/v1/payment-requests", "ownership"): (
        "test_a_trader_cannot_open_a_request_under_another_trader"
    ),
    ("POST", "/api/v1/payment-requests", "permission"): (
        "test_an_admin_without_the_request_permission_is_refused"
    ),
    ("POST", "/api/v1/payment-requests/{payment_request_id}/cancel", "ownership"): (
        "test_a_trader_cannot_cancel_another_traders_request"
    ),
    ("POST", "/api/v1/payment-requests/{payment_request_id}/cancel", "permission"): (
        "test_an_admin_without_the_request_permission_is_refused"
    ),
    # M6 slice 1. One entry: a `PERMISSION` route owes the permission negative only. Two tests
    # cover it — an internal caller without the grant, and a trader, who holds no permissions
    # at all — and the named one is the internal case, which is what this class is about.
    ("POST", "/api/v1/payment-batches/preview", "permission"): (
        "test_the_preview_needs_the_read_permission"
    ),
    # M6 slice 2. One entry each, for the same reason. The create's negative signs in as a role
    # holding `payment_batch.read` and not `.create` — `business_admin`, per
    # `20260801_0008_seed_rbac_catalogue.py:276` — which is stronger than a role holding
    # nothing: it proves the route wants *this* grant rather than merely some grant, and it is
    # the exact distinction the slice 1 negative control found a behavioural test cannot make.
    ("POST", "/api/v1/payment-batches", "permission"): (
        "test_creating_needs_the_create_permission_and_not_merely_the_read"
    ),
    ("GET", "/api/v1/payment-batches", "permission"): (
        "test_listing_batches_needs_the_read_permission"
    ),
    ("GET", "/api/v1/payment-batches/{batch_id}", "permission"): (
        "test_reading_one_batch_needs_the_read_permission"
    ),
    # M6 slice 3. The negative signs in as an accountant-adjacent role holding
    # every *other* batch grant, so it proves the route wants this grant rather
    # than merely some grant.
    ("POST", "/api/v1/payment-batches/{batch_id}/versions/{version_id}/finalize", "permission"): (
        "test_finalizing_needs_the_finalize_permission"
    ),
    ("POST", "/api/v1/payment-batches/{batch_id}/versions", "permission"): (
        "test_replacing_needs_the_version_create_permission"
    ),
    # G-5 renamed this. The route now admits either cancellation grant and the command picks
    # between them on the batch's status, so "cancelling needs cancel_draft" was true only of a
    # draft — which is the case the negative it names actually asserts.
    ("POST", "/api/v1/payment-batches/{batch_id}/cancel", "permission"): (
        "test_cancelling_a_draft_needs_the_cancel_draft_permission"
    ),
    # M7 slice 1. Each negative signs in holding every *other* batch grant, so it proves the
    # route wants this particular one — which for approve and reject is the whole separation
    # rule, one layer above the CHECK constraint that enforces it.
    (
        "GET",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/approval-view",
        "permission",
    ): "test_the_approval_view_needs_its_own_read_permission",
    (
        "POST",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/approve",
        "permission",
    ): "test_approving_needs_the_approve_permission",
    (
        "POST",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/reject",
        "permission",
    ): "test_rejecting_needs_the_reject_permission",
    (
        "POST",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/exports/preview",
        "permission",
    ): "test_generating_a_preview_needs_the_preview_permission",
    (
        "POST",
        "/api/v1/payment-batches/{batch_id}/versions/{version_id}/exports/final",
        "permission",
    ): "test_generating_a_final_export_needs_the_final_permission",
    ("GET", "/api/v1/bank-exports/{export_id}", "permission"): (
        "test_reading_an_export_needs_the_read_permission"
    ),
    ("GET", "/api/v1/bank-exports/{export_id}/download", "permission"): (
        "test_downloading_needs_the_download_permission_and_is_refused_to_a_trader"
    ),
    ("POST", "/api/v1/bank-exports/{export_id}/mark-sent-to-bank", "permission"): (
        "test_marking_sent_needs_the_mark_sent_permission"
    ),
    # M8 slice 1. Five entries, and one test covers the whole surface rather than five near-copies.
    # `15_Agent_Implementation_Plan.md:1069` states the requirement as "trader cannot access bundle
    # or internal segment" — a claim about the surface, not about a route — and five tests differing
    # only in a path would let a sixth route be added with no test at all while the file still
    # looked thorough. The test parametrises over the live route table, so a route added later is
    # covered by construction.
    ("POST", "/api/v1/bank-result-bundles", "permission"): (
        "test_no_bundle_route_answers_a_caller_without_the_permission"
    ),
    ("GET", "/api/v1/bank-result-bundles", "permission"): (
        "test_no_bundle_route_answers_a_caller_without_the_permission"
    ),
    ("GET", "/api/v1/bank-result-bundles/{bundle_id}", "permission"): (
        "test_no_bundle_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/bank-result-bundles/{bundle_id}/batch-links", "permission"): (
        "test_no_bundle_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/bank-result-bundles/{bundle_id}/close", "permission"): (
        "test_no_bundle_route_answers_a_caller_without_the_permission"
    ),
    # M8 slice 2. One test over the surface, for the reason the bundle entries give.
    (
        "POST",
        "/api/v1/bank-result-bundles/{bundle_id}/receipt-segments/external",
        "permission",
    ): "test_no_segment_route_answers_a_caller_without_the_permission",
    (
        "POST",
        "/api/v1/bank-result-bundles/{bundle_id}/receipt-segments/crop",
        "permission",
    ): "test_no_segment_route_answers_a_caller_without_the_permission",
    ("GET", "/api/v1/receipt-segments/{segment_id}", "permission"): (
        "test_no_segment_route_answers_a_caller_without_the_permission"
    ),
    # M0 slice A2. The same test, and it now sweeps rather than naming two paths by hand — it
    # asserts that the reads it exercises are every segment read the contract publishes, so this
    # citation covers a route the old shape would have left untested while still reading as
    # thorough.
    (
        "GET",
        "/api/v1/bank-result-bundles/{bundle_id}/receipt-segments",
        "permission",
    ): "test_no_segment_route_answers_a_caller_without_the_permission",
    # M8 slice 3. One test over the surface, for the reason the two families above give.
    ("GET", "/api/v1/manual-review-tasks", "permission"): (
        "test_no_review_route_answers_a_caller_without_the_permission"
    ),
    ("GET", "/api/v1/manual-review-tasks/{task_id}", "permission"): (
        "test_no_review_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/manual-review-tasks/{task_id}/assign", "permission"): (
        "test_no_review_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/manual-review-tasks/{task_id}/start", "permission"): (
        "test_no_review_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/manual-review-tasks/{task_id}/resolve", "permission"): (
        "test_no_review_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/manual-review-tasks/{task_id}/cancel", "permission"): (
        "test_no_review_route_answers_a_caller_without_the_permission"
    ),
    # M9 slice 1. **One test per route rather than one over the surface**, because the two
    # permissions are not interchangeable here and a single sweep would hide that. The decision
    # routes are negated with `system_worker`, which holds `matching_candidate.create` and not
    # `.review` (`20260801_0008:354`) — an actor that gets past any "some candidate grant" guard
    # and must still be refused. A role holding neither, which is what a surface sweep uses,
    # would be refused by a guard asking for the wrong permission entirely.
    (
        "POST",
        "/api/v1/receipt-segments/{segment_id}/matching-candidates",
        "permission",
    ): "test_proposing_needs_the_create_permission",
    (
        "GET",
        "/api/v1/receipt-segments/{segment_id}/matching-candidates",
        "permission",
    ): "test_listing_needs_the_review_permission",
    (
        "POST",
        "/api/v1/matching-candidates/{candidate_id}/accept-for-confirmation",
        "permission",
    ): "test_accepting_needs_the_review_permission",
    ("POST", "/api/v1/matching-candidates/{candidate_id}/reject", "permission"): (
        "test_rejecting_needs_the_review_permission"
    ),
    # M9 slice 2. **One test over the surface here, unlike slice 1's one per route**, and the
    # difference is not laziness: `20260801_0008:218-220` seeds all three evidence permissions to
    # `accountant` and to nobody else, so no role holds a proper subset and a sharper negative
    # does not exist. The test asserts that fact rather than implying a sharpness it cannot have.
    # M0 slice A2's read, and the same test — which that slice made sharper rather than longer.
    # The read takes `receipt_segment.read` while the three writes take evidence permissions, so
    # `manager` appears there twice: refused on every write and **permitted** on the read. The
    # negative for the read itself is `business_admin`, which holds no segment grant at all.
    ("GET", "/api/v1/evidence-links/{link_id}", "permission"): (
        "test_no_evidence_route_answers_a_caller_without_the_permission"
    ),
    # M0 slice C's list, covered by the same test and for the same reason: it shares the read's
    # guard, so `business_admin` — holding no segment grant at all — is its negative too.
    ("GET", "/api/v1/evidence-links", "permission"): (
        "test_no_evidence_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/evidence-links", "permission"): (
        "test_no_evidence_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/evidence-links/{link_id}/replace", "permission"): (
        "test_no_evidence_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/evidence-links/{link_id}/void", "permission"): (
        "test_no_evidence_route_answers_a_caller_without_the_permission"
    ),
    # M9 slices 3 and 4. One test per route, because the two permissions are separate and the
    # negative actor is sharp: `manager` holds `payment_attempt.read` (`20260801_0008:313`) and
    # neither confirmation grant, so it gets past any "some attempt permission" guard.
    ("POST", "/api/v1/payment-attempts/{attempt_id}/confirm-paid", "permission"): (
        "test_confirming_paid_needs_the_confirm_paid_permission"
    ),
    ("POST", "/api/v1/payment-attempts/{attempt_id}/confirm-failed", "permission"): (
        "test_confirming_failed_needs_the_confirm_failed_permission"
    ),
    # M9 slice 3B. One test over both, because they share a permission — and `manager` is still
    # the sharp negative, holding `payment_attempt.read` and not `create_retry`.
    ("POST", "/api/v1/payment-attempts/{attempt_id}/mark-retry-required", "permission"): (
        "test_no_retry_route_answers_a_caller_without_the_permission"
    ),
    ("POST", "/api/v1/payment-attempts/{attempt_id}/retry", "permission"): (
        "test_no_retry_route_answers_a_caller_without_the_permission"
    ),
    # M9 slice 5. One test over both, because `20260801_0008:250-251` gives both grants to the
    # accountant alone — and `manager` is the sharp negative, holding every batch approval
    # permission and neither of these.
    (
        "POST",
        "/api/v1/payment-requests/{request_id}/publications/preview",
        "permission",
    ): "test_a_manager_may_neither_preview_nor_publish",
    ("POST", "/api/v1/payment-requests/{request_id}/publications", "permission"): (
        "test_a_manager_may_neither_preview_nor_publish"
    ),
    # M9 slice 6. The internal reads share the preview permission and its negative test.
    ("GET", "/api/v1/payment-requests/{request_id}/publications", "permission"): (
        "test_a_manager_may_neither_preview_nor_publish"
    ),
    (
        "GET",
        "/api/v1/payment-requests/{request_id}/publications/current",
        "permission",
    ): "test_a_manager_may_neither_preview_nor_publish",
    # M9 slice 7B, re-pointed by the owner's decision of 2026-09-08. The entry used to name
    # `test_nobody_holds_the_correction_permission_by_default`, and its sharpness came from the
    # emptiness of the grant: nobody held `payment_publication.correct`, so the accountant who
    # could publish was refused. `20260914_0045` gave the preparer's half to `accountant`, that
    # test became the positive case, and **this citation was left pointing at a name that no
    # longer existed** — caught by `test_every_claimed_test_exists` below, which is the only
    # reason the rename did not quietly empty this row.
    #
    # The replacement is sharper than what it replaces rather than merely current: `manager` holds
    # the *approver's* grant and not the preparer's, so it proves the route asks for
    # `payment_attempt.correct_result` specifically. An account holding neither would be refused
    # by a guard that asked for any correction grant at all.
    (
        "POST",
        "/api/v1/payment-requests/{request_id}/publications/corrections",
        "permission",
    ): "test_the_approver_alone_cannot_prepare_a_correction",
    # The trader's three, all covered by one test — and it is one test on purpose. The claim is
    # not "each route refuses" but "a second trader cannot tell these requests exist", which is a
    # property of the surface rather than of any route on it. `404` is what it asserts, and a
    # per-route test asserting `404` three times would be three copies of one idea.
    (
        "GET",
        "/api/v1/me/trader/payment-requests/{request_id}/publication",
        "ownership",
    ): "test_another_trader_gets_404_and_not_403",
    (
        "POST",
        "/api/v1/me/trader/payment-requests/{request_id}/acknowledge-result",
        "ownership",
    ): "test_another_trader_gets_404_and_not_403",
    (
        "POST",
        "/api/v1/me/trader/payment-requests/{request_id}/dispute-result",
        "ownership",
    ): "test_another_trader_gets_404_and_not_403",
    # M10 slice 1. The ownership half is one test over the routes that name an order — the claim
    # is "a second trader cannot tell this order exists", which is a property of the surface. The
    # list's ownership case is separate because it is about which rows come back, not about a 404.
    ("POST", "/api/v1/gold-sale-orders", "ownership"): (
        "test_a_traders_list_holds_only_their_own_orders"
    ),
    ("POST", "/api/v1/gold-sale-orders", "permission"): "test_a_manager_cannot_price_an_order",
    ("GET", "/api/v1/gold-sale-orders", "ownership"): (
        "test_a_traders_list_holds_only_their_own_orders"
    ),
    ("GET", "/api/v1/gold-sale-orders", "permission"): "test_an_accountant_sees_every_order",
    ("GET", "/api/v1/gold-sale-orders/{order_id}", "ownership"): (
        "test_another_trader_cannot_see_or_submit_the_order"
    ),
    ("GET", "/api/v1/gold-sale-orders/{order_id}", "permission"): (
        "test_an_accountant_sees_every_order"
    ),
    ("GET", "/api/v1/gold-sale-orders/{order_id}/dispatches", "ownership"): (
        "test_another_trader_cannot_see_or_submit_the_order"
    ),
    ("GET", "/api/v1/gold-sale-orders/{order_id}/dispatches", "permission"): (
        "test_an_accountant_sees_every_order"
    ),
    ("POST", "/api/v1/gold-sale-orders/{order_id}/submit", "ownership"): (
        "test_another_trader_cannot_see_or_submit_the_order"
    ),
    ("POST", "/api/v1/gold-sale-orders/{order_id}/submit", "permission"): (
        "test_a_manager_cannot_price_an_order"
    ),
    # Pricing is internal only, and the manager is the sharp negative: it holds `gold_sale.read`
    # and not `.price`, so a guard asking for "some gold-sale grant" would let it through.
    ("POST", "/api/v1/gold-sale-orders/{order_id}/pricing-versions", "permission"): (
        "test_a_manager_cannot_price_an_order"
    ),
    # M10 slice 2. Two different refusals, so two different tests: a second trader gets 404
    # because the order is not theirs, and an accountant gets 403 because a claim is the trader's
    # to make.
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/incoming-payment-receipts",
        "ownership",
    ): "test_another_trader_cannot_claim_against_this_order",
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/incoming-payment-receipts",
        "permission",
    ): "test_an_accountant_cannot_claim_on_a_traders_behalf",
    # M10 slice 3. **One test for all five**, and deliberately so: the property is that a trader
    # holds none of the three `bank_statement.*` permissions, and checking four routes while
    # leaving the fifth is how a list endpoint becomes the leak. A single test that walks every
    # route in the surface cannot be half-updated when a sixth route is added — it will simply
    # not cover it, and this table will say so.
    (
        "POST",
        "/api/v1/bank-statements",
        "permission",
    ): "test_no_trader_can_see_or_touch_a_statement",
    # M10 slice 5, and one test for all three for the same reason as the block above: the property
    # is that a trader holds neither matching permission, and checking two routes while leaving the
    # third is how a list endpoint becomes the leak.
    (
        "POST",
        "/api/v1/incoming-payment-receipts/{receipt_id}/matches",
        "permission",
    ): "test_no_trader_can_reach_the_matching_surface",
    (
        "GET",
        "/api/v1/incoming-payment-receipts/{receipt_id}/matches",
        "permission",
    ): "test_no_trader_can_reach_the_matching_surface",
    (
        "POST",
        "/api/v1/incoming-payment-receipts/{receipt_id}/matches/{match_id}/reject",
        "permission",
    ): "test_no_trader_can_reach_the_matching_surface",
    # M11 Screens slice 6's two reads, on the same test and for the reason it gives: the surface is
    # checked whole, because one read left out of the sweep is the list endpoint that leaks.
    (
        "GET",
        "/api/v1/incoming-payment-receipts/{receipt_id}",
        "permission",
    ): "test_no_trader_can_reach_the_matching_surface",
    (
        "GET",
        "/api/v1/incoming-payment-receipts/{receipt_id}/matches/{match_id}",
        "permission",
    ): "test_no_trader_can_reach_the_matching_surface",
    # M10 slice 6, and its own test rather than the matching one: the permission is different
    # (`incoming_payment.confirm`), so a test that only proved `.match` is denied would prove
    # nothing about this route.
    (
        "POST",
        "/api/v1/incoming-payment-receipts/{receipt_id}/confirm",
        "permission",
    ): "test_no_trader_can_confirm_their_own_payment",
    # M10 slice 7. The sharp one, and the plan names it: somebody who may *record* a dispatch and
    # may not *authorise an override*. The test covers the trader too, but the warehouse operator
    # is the case `SEC-DISPATCH-001` is about.
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/dispatches",
        "permission",
    ): "test_a_warehouse_operator_cannot_override_the_guard",
    # M10 slice 8.
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/dispatches/{dispatch_id}/acknowledge",
        "ownership",
    ): "test_a_second_trader_cannot_acknowledge_somebody_elses_gold",
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/dispatches/{dispatch_id}/acknowledge",
        "permission",
    ): "test_the_centre_cannot_acknowledge_on_a_traders_behalf",
    (
        "POST",
        "/api/v1/gold-sale-orders/{order_id}/close",
        "permission",
    ): "test_no_trader_can_close_their_own_order",
    # M11 slice 2. The permission negative for the first queue. Its own test rather than a shared
    # one: the refusal that matters here is a *trader* being refused an internal work surface,
    # which is a different chain from an admin missing a grant.
    # M11 slices 2 and 3. All eleven point at the same two sweep tests, which iterate the queue
    # registry rather than naming paths. That is deliberate and stronger than eleven separate
    # tests: a queue added in slice 4 is covered the moment it is registered, where a per-path test
    # would have to be remembered. The sweep asserts both refusals — a trader, and an
    # authenticated admin holding no grant.
    **{
        ("GET", f"/api/v1/queues/{queue}", "permission"): (
            "test_no_trader_can_reach_any_queue"
        )
        for queue in (
            "new-requests",
            "correction-responses",
            "eligible-for-batching",
            "draft-invalid-batch-versions",
            "approved-exports-awaiting-send",
            "sent-attempts-awaiting-result",
            "unresolved-bundles-segments",
            "failed-partial-retry-payments",
            "incoming-receipts-requiring-review",
            "trader-disputes",
            "reconciliation-tasks",
            # M11 slice 4.
            "batch-versions-awaiting-approval",
            "orders-ready-for-dispatch",
            "blocked-dispatches",
            "receipt-confirmation-work",
            # M11 slice 5.
            "quarantined-files-exports",
        )
    },
    # M11 slice 7. Its own test rather than the queue sweep: the refusal that matters here is a
    # role holding queue grants but *not* `report.read` — a different chain from a trader being
    # refused an internal queue.
    (
        "GET",
        "/api/v1/reports/queue-summary",
        "permission",
    ): "test_a_role_without_the_report_grant_cannot_ask",
    # M11 Screens slice 2. The index refuses nobody, so its negative is not a status code — it is
    # that a queue whose grant the caller lacks is **absent from the response**, and that the
    # absence is not the whole list going missing. The named test holds both halves.
    ("GET", "/api/v1/queues", "permission"): (
        "test_the_index_omits_a_queue_whose_grant_the_caller_lacks"
    ),
    # M11 Screens slice 4. The read that supplies the four commands' precondition. Its negative
    # names a caller holding no attempt grant at all — and the paired positive is `manager`, who
    # holds the read and neither confirmation, because "the read is refused" is also satisfied by
    # a route nobody can reach.
    ("GET", "/api/v1/payment-attempts/{attempt_id}", "permission"): (
        "test_reading_an_attempt_needs_its_own_grant_and_is_not_permission_to_confirm"
    ),
    # M0 slice E. Its own name rather than the one above, for the reason the classification gives:
    # the two routes share a grant and fail differently, and one test over both would let the list
    # go unasserted while the entry still looked covered.
    ("GET", "/api/v1/payment-attempts", "permission"): (
        "test_searching_attempts_needs_the_read_grant"
    ),
    # M11 slice 1. Three separate tests rather than one shared name, because the three routes fail
    # in three different ways. A leaky list returns rows; a leaky mark-read edits one row that is
    # not the caller's; a leaky mark-all-read edits *every* row in the table and returns a count
    # that looks plausible. The third is the one a single shared test would most easily miss, and
    # it is the only one whose damage is unbounded.
    (
        "GET",
        "/api/v1/notifications",
        "ownership",
    ): "test_a_recipient_sees_only_notifications_addressed_to_them",
    (
        "POST",
        "/api/v1/notifications/{notification_id}/mark-read",
        "ownership",
    ): "test_marking_somebody_elses_notification_read_is_not_found",
    (
        "POST",
        "/api/v1/notifications/mark-all-read",
        "ownership",
    ): "test_marking_all_read_leaves_every_other_recipient_untouched",
    ("GET", "/api/v1/bank-statements", "permission"): "test_no_trader_can_see_or_touch_a_statement",
    (
        "GET",
        "/api/v1/bank-statements/{statement_id}",
        "permission",
    ): "test_no_trader_can_see_or_touch_a_statement",
    (
        "POST",
        "/api/v1/bank-statements/{statement_id}/import-runs",
        "permission",
    ): "test_no_trader_can_see_or_touch_a_statement",
    (
        "GET",
        "/api/v1/bank-statements/{statement_id}/import-runs",
        "permission",
    ): "test_no_trader_can_see_or_touch_a_statement",
    # M9 slice 5B. Its own test, not the shared one: this route authorises through a *publication*
    # id rather than a request id, so it is a different chain and a separate way to get it wrong.
    (
        "GET",
        "/api/v1/me/trader/publications/{publication_id}/share-file",
        "ownership",
    ): "test_another_trader_cannot_download_the_share_file",
    # M5 slice 8. The two reads, four entries because both are `DUAL`. The ownership pair
    # answers `404` and the permission pair `403`, and each is asserted in its own test
    # rather than shared: the list's ownership case is about which rows come back, and the
    # detail's is about two answers being byte-identical.
    ("GET", "/api/v1/payment-requests", "ownership"): (
        "test_a_traders_list_holds_only_its_own_requests"
    ),
    ("GET", "/api/v1/payment-requests", "permission"): (
        "test_listing_needs_the_read_permission"
    ),
    ("GET", "/api/v1/payment-requests/{payment_request_id}", "ownership"): (
        "test_another_traders_request_is_indistinguishable_from_a_missing_one"
    ),
    ("GET", "/api/v1/payment-requests/{payment_request_id}", "permission"): (
        "test_reading_one_request_needs_the_read_permission"
    ),
    # M5 slice 7. Three entries, one each: `PERMISSION` routes owe the permission
    # negative only. All three answer `403` rather than `404` — an internal caller already
    # knows requests exist and is being told they lack a grant, which is the distinction
    # the beneficiary note above draws.
    (
        "POST",
        "/api/v1/payment-requests/{payment_request_id}/start-review",
        "permission",
    ): "test_starting_a_review_needs_the_review_permission",
    (
        "POST",
        "/api/v1/payment-requests/{payment_request_id}/request-correction",
        "permission",
    ): "test_returning_a_request_needs_the_correction_permission",
    (
        "POST",
        "/api/v1/payment-requests/{payment_request_id}/mark-eligible-for-batching",
        "permission",
    ): "test_marking_eligible_needs_the_mark_eligible_permission",
    # M5 slice 5. Four more, because two DUAL routes each owe both kinds.
    ("POST", "/api/v1/payment-requests/{payment_request_id}/revisions", "ownership"): (
        "test_a_trader_cannot_correct_another_traders_request"
    ),
    ("POST", "/api/v1/payment-requests/{payment_request_id}/revisions", "permission"): (
        "test_an_admin_without_the_revision_permission_is_refused"
    ),
    ("GET", "/api/v1/payment-requests/{payment_request_id}/revisions", "ownership"): (
        "test_a_trader_cannot_read_another_traders_revision_history"
    ),
    ("GET", "/api/v1/payment-requests/{payment_request_id}/revisions", "permission"): (
        "test_an_admin_without_the_revision_permission_is_refused"
    ),
    ("POST", "/api/v1/payment-requests/{payment_request_id}/submit", "ownership"): (
        "test_a_trader_cannot_submit_another_traders_request"
    ),
    ("POST", "/api/v1/payment-requests/{payment_request_id}/submit", "permission"): (
        "test_an_admin_without_the_submit_permission_is_refused"
    ),
}

# Nothing is pending. Kept as an empty dict rather than deleted, because the checks
# below compare against it and a deleted name would make them pass by absence —
# and because the next protected route to ship needs somewhere to be owed from.
#
# `test_every_guarded_route_has_its_negative_tests_or_an_owner` is what makes an empty
# dict safe: it walks the *live routes* and requires each guarded one to appear in one
# collection or the other, so emptying this one cannot quietly widen the gap it used
# to record — the obligation comes from the router, not from this dict's length.
PENDING_NEGATIVE_COVERAGE: dict[tuple[str, str, str], str] = {}


def routes_of(app: object) -> list[tuple[str, str]]:
    """Every `/api/v1` route the built application serves.

    Walks `original_router` and accumulates `include_context.prefix`, because this
    FastAPI version stores each `include_router` call as a private wrapper whose own
    `path` is `None` and whose children carry unprefixed paths. The same walk as
    `test_permission_guards.py`, and duplicated deliberately: a shared helper in a
    third file is a third thing to keep working, and the floor below is what proves
    this copy still reads the real surface.
    """

    found: list[tuple[str, str]] = []
    seen: set[int] = set()

    def walk(node: object, prefix: str) -> None:
        if id(node) in seen:
            return
        seen.add(id(node))

        context = getattr(node, "include_context", None)
        nested_prefix = prefix + (getattr(context, "prefix", "") or "")

        nested = getattr(node, "original_router", None)
        if nested is not None:
            walk(nested, nested_prefix)
        for child in getattr(node, "routes", []) or []:
            walk(child, nested_prefix)

        path = getattr(node, "path", None)
        methods = getattr(node, "methods", None) or set()
        if not path:
            return
        full = path if path.startswith("/api/v1") else f"{prefix}{path}"
        if not full.startswith("/api/v1"):
            return
        for method in sorted(methods):
            if method in {"HEAD", "OPTIONS"}:
                continue
            found.append((method, full))

    walk(app, "")
    return found


def published_operation_count() -> int:
    """How many operations the committed contract publishes.

    Used as the route-count floor. The contract is the right source because it is
    held equal to the application by `pnpm openapi:check` and pinned operation by
    operation by `test_openapi_contract.py` — so it cannot be quietly lowered to
    make this gate pass.
    """

    import json

    contract = json.loads(
        (REPOSITORY_ROOT / "services" / "backend" / "openapi" / "v1.json").read_text(
            encoding="utf-8"
        )
    )
    return sum(
        1
        for item in contract["paths"].values()
        for method in item
        if method in {"get", "post", "put", "patch", "delete"}
    )


def defined_test_names() -> set[str]:
    """Every test function defined anywhere in the suite."""

    found: set[str] = set()
    for path in TESTS.rglob("*.py"):
        found.update(
            re.findall(r"^\s*def (test_[a-z0-9_]+)\(", path.read_text(encoding="utf-8"), re.M)
        )
    return found


@pytest.fixture
def live_routes(app_factory: Any) -> list[tuple[str, str]]:
    app, _runtime, _settings = app_factory()
    return routes_of(app)


class TestTheEnumerationIsReal:
    """Guard the guard, first. Everything below is vacuous without these."""

    def test_the_reader_finds_the_whole_surface(self, live_routes: list[tuple[str, str]]) -> None:
        """The floor, derived rather than written down.

        A hand-written `>= 22` cannot guard itself: a negative control lowered it to
        `>= 0` and nothing failed, because the only test checking the floor *was* the
        floor. So the number comes from the committed OpenAPI contract — which
        `pnpm openapi:check` holds equal to the application, and which
        `test_openapi_contract.py` pins operation by operation.

        Lowering the floor now means regenerating a gated artifact, which is a
        different and far louder act than editing an integer in a test.
        """

        published = published_operation_count()

        assert published >= 20, (
            f"the committed contract publishes only {published} operations, so the "
            "floor it supplies would not constrain anything"
        )
        assert len(live_routes) >= published, (
            f"only {len(live_routes)} routes found against {published} published "
            "operations. The permission gate's reader once returned two of twenty-two "
            "because FastAPI nests routers privately; if that has changed again, this "
            "gate is checking almost nothing."
        )
        for anchor in (
            ("POST", "/api/v1/auth/admin/login"),
            ("PATCH", "/api/v1/me/trader/profile"),
            ("POST", "/api/v1/traders/{trader_id}/approve"),
        ):
            assert anchor in live_routes, f"{anchor} is missing from the reader's output"

    def test_there_are_routes_of_each_guarded_class(self) -> None:
        for guarded in NEGATIVE_TEST_REQUIRED:
            assert any(value == guarded for value in ROUTE_CLASSES.values()), (
                f"no route is classified {guarded!r}, so its obligations are vacuous"
            )


class TestEveryRouteIsClassified:
    def test_no_route_escapes_classification(self, live_routes: list[tuple[str, str]]) -> None:
        """A new protected surface must be classified before it ships."""

        unclassified = sorted(route for route in live_routes if route not in ROUTE_CLASSES)

        assert unclassified == [], (
            "these routes are served and not classified, so nothing decides whether "
            f"they owe a negative test:\n{unclassified}"
        )

    def test_no_classification_names_a_route_that_is_gone(
        self, live_routes: list[tuple[str, str]]
    ) -> None:
        """A stale entry exempts nothing while reading like a decision."""

        stale = sorted(route for route in ROUTE_CLASSES if route not in live_routes)

        assert stale == [], f"classified routes that no longer exist: {stale}"


class TestTheDefinitionOfDone:
    def test_every_guarded_route_has_its_negative_tests_or_an_owner(
        self, live_routes: list[tuple[str, str]]
    ) -> None:
        """The sentence itself, enumerated.

        For every route whose class carries an obligation, a negative test of that
        kind is either named here or owned by a named slice. Neither is not an
        option, and that is the difference between this and a checklist.
        """

        missing: list[str] = []
        for method, path in sorted(live_routes):
            for kind in NEGATIVE_TEST_REQUIRED.get(ROUTE_CLASSES.get((method, path), ""), ()):
                key = (method, path, kind)
                if key not in NEGATIVE_COVERAGE and key not in PENDING_NEGATIVE_COVERAGE:
                    missing.append(f"{method} {path} needs a {kind} negative test")

        assert missing == [], (
            "M3's Definition of Done is not met for these routes:\n"
            + "\n".join(f"  {entry}" for entry in missing)
            + "\nName the test in NEGATIVE_COVERAGE, or record the slice that owes it "
            "in PENDING_NEGATIVE_COVERAGE."
        )

    def test_every_claimed_test_exists(self) -> None:
        """A citation pointing at nothing is worse than an honest deferral."""

        known = defined_test_names()
        broken = sorted(
            f"{method} {path} ({kind}) -> {name}"
            for (method, path, kind), name in NEGATIVE_COVERAGE.items()
            if name not in known
        )

        assert broken == [], f"claimed negative tests that do not exist: {broken}"

    def test_every_pending_entry_names_an_owner_and_a_live_route(
        self, live_routes: list[tuple[str, str]]
    ) -> None:
        for (method, path, kind), owner in sorted(PENDING_NEGATIVE_COVERAGE.items()):
            assert (method, path) in live_routes, (
                f"{method} {path} is pending a {kind} test and is not served — a "
                "deferral for a route that does not exist"
            )
            assert owner.startswith("M"), f"{method} {path} defers to {owner!r}, no milestone"

    def test_nothing_is_both_covered_and_pending(self) -> None:
        overlap = sorted(set(NEGATIVE_COVERAGE) & set(PENDING_NEGATIVE_COVERAGE))

        assert overlap == [], (
            f"these are claimed covered and also deferred: {overlap}. One of the two is "
            "wrong, and a reader cannot tell which."
        )


class TestSurfaceWideProperties:
    """Two properties of the whole surface rather than of any one route."""

    def test_no_route_changes_state_through_a_get(self, live_routes: list[tuple[str, str]]) -> None:
        """SEC-CSRF-002. `12_Security_RBAC_Audit.md:497` prohibits it in terms.

        This is what makes the CSRF exemption for safe methods safe to treat as
        exhaustive: `cookies.SAFE_METHODS` skips the token check for GET, HEAD,
        OPTIONS and TRACE, and that is only correct while no GET writes anything. A
        state-changing GET would be reachable by a cross-site image tag, with no
        token and no preflight.

        Checked structurally, by requiring every GET route to be one this file has
        classified as a read. A behavioural version would need a mutation oracle per
        route, and the structural one fails on the thing that actually goes wrong —
        somebody adding a GET that writes.
        """

        writing_verbs = (
            "create",
            "update",
            "delete",
            "revoke",
            "approve",
            "reject",
            "suspend",
            "reactivate",
            "rename",
            "register",
            "login",
            "logout",
        )

        # **Tokens, not substrings.** M11 slice 3 added `/queues/approved-exports-awaiting-send`
        # — a read — and the substring form flagged it, because "approve" is inside "approved".
        # This repository has now been bitten by a text scan matching a word inside a word often
        # enough to have a rule about it: a prohibition scan compares *tokens*.
        #
        # Splitting on `/` and `-` is exact for this surface, because every path here is kebab-case
        # and every action verb is its own segment (`/traders/{id}/approve`). The check stays
        # sensitive to what it is for — a GET named for an action — and stops firing on adjectives
        # that describe a noun.
        def tokens(path: str) -> set[str]:
            return {token for part in path.lower().split("/") for token in part.split("-")}

        offenders = [
            f"GET {path}"
            for method, path in sorted(live_routes)
            if method == "GET" and tokens(path) & set(writing_verbs)
        ]

        assert offenders == [], (
            "these GET routes name a state-changing action, and a GET carries no CSRF "
            f"token: {offenders}. Doc 12:497 prohibits state-changing GET endpoints."
        )

    def test_no_migration_inserts_a_credential(self) -> None:
        """SEED-ACCT-001. `12_Security_RBAC_Audit.md:386` forbids it.

        A seeded credential is one that exists in every deployment, is identical
        across them, and is published in the repository. Migration `_0008` seeds the
        RBAC catalogue and states in its own docstring that it inserts no credential;
        this is the check that keeps that true for every migration after it.

        Scanned for the *columns* rather than for the word "password": a migration
        that inserted into `admin_users` at all would be creating an identity, and
        `password_hash` is `NOT NULL`, so naming the table in an INSERT is the
        signal.
        """

        versions = REPOSITORY_ROOT / "services" / "backend" / "alembic" / "versions"
        migrations = sorted(versions.glob("*.py"))

        assert len(migrations) >= 13, (
            f"only {len(migrations)} migrations found; the scan below would check almost nothing"
        )

        offenders: list[str] = []
        for path in migrations:
            text = path.read_text(encoding="utf-8")
            # Comments and docstrings discuss this rule at length, so only executable
            # INSERT text counts — the same lesson as the frontend storage check,
            # where matching prose made the gate trip on its own explanation.
            statements = re.findall(r"INSERT\s+INTO\s+([a-z_\"\.]+)", text, re.I)
            for target in statements:
                table = target.strip('"').split(".")[-1]
                if table in {"admin_users", "trader_users"}:
                    offenders.append(f"{path.name} inserts into {table}")

        assert offenders == [], (
            "a migration creates an identity, which means a credential shipped in the "
            f"image and identical in every deployment: {offenders}"
        )


class TestMandatoryQaCases:
    """Doc 14 §16's cases, counted against the document rather than described."""

    def test_the_qa_sections_still_exist(self) -> None:
        """Guard the guard: a renamed heading would make the counts below zero."""

        document = QA_DOCUMENT.read_text(encoding="utf-8")

        for heading in (
            "## 16.1 Permission matrix",
            "## 16.2 Trader isolation",
            "## 16.3 Separation of duties",
            "## 16.4 Session and recent-auth",
        ):
            assert heading in document, f"doc 14 no longer contains {heading!r}"

    def test_the_isolation_ledger_lives_with_its_tests(self) -> None:
        """§16.2's seven cases are accounted for where they are exercised.

        Deliberately not re-counted here. `tests/integration/test_trader_isolation.py`
        holds the ledger and asserts it against doc 14; a second count in this file
        would be the fifth copy of a number this project has already been bitten by.
        This only checks the ledger is still there and still self-checking.
        """

        source = (TESTS / "integration" / "test_trader_isolation.py").read_text(encoding="utf-8")

        assert "MANDATORY_IDOR_CASES" in source
        assert "def test_the_ledger_accounts_for_all_seven_mandatory_cases(" in source

    def test_the_permission_matrix_has_a_negative_test_at_all(self) -> None:
        """§16.1: positive **and** negative, and role names are not sufficient.

        The narrowest honest claim. Doc 14 wants every permission covered both ways;
        M3 declares four and exercises one denial through HTTP. What this asserts is
        that the denial path is exercised at all — because until slice 10 it was not,
        across five merged slices, and the guard's `ForbiddenError` had never once
        been reached by a test.
        """

        source = (TESTS / "integration" / "test_trader_registration.py").read_text(encoding="utf-8")

        assert "def test_an_authenticated_admin_without_the_permission_is_refused(" in source
        assert "def test_the_same_call_succeeds_for_a_role_that_holds_the_permission(" in source
