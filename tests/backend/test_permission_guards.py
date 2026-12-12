"""The permission guards, and the two lists they depend on staying honest.

Two gates here, and they cover different failures.

The **drift gate** compares the inlined `APPROVED_PERMISSIONS` against the
approved catalogue. The copy exists because `docs/` is not in the container image
— a module parsing the catalogue at import would crash every deployment on
start-up, which is exactly what the first version of `app/security/permissions.py`
did. The copy is the right answer; an ungated copy is not.

The **declaration gate** requires every route under `/api/v1` either to declare a
permission or to appear in an explicit allowlist. `12_Security_RBAC_Audit.md:629`
requires unknown permissions to fail closed, and a route that simply forgot to
declare one is the same hole by a different route. Making the omission a build
failure is the only version that survives a busy week.

Covers: SEC-PERM-001, SEC-PERM-003, SEC-PERM-004, SEC-PERM-005, SEC-PERM-006,
SEC-PERM-007, SEC-PERM-008.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest
from app.security.permission_catalogue import APPROVED_PERMISSIONS
from app.security.permissions import UnknownPermission, declare

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPOSITORY_ROOT / "services" / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from scripts.rbac_catalogue import (  # noqa: E402
    deprecated_aliases,
    permissions,
)

# Routes that legitimately carry no permission, each with the reason. An entry
# here is a decision; the absence of an entry is a build failure.
#
# Keyed by (method, path) rather than by prefix: a prefix rule would silently
# exempt every future route someone mounted underneath it, which is the failure
# this gate exists to prevent.
UNGUARDED_ROUTES: dict[tuple[str, str], str] = {
    ("GET", "/api/v1/health/live"): "liveness must answer before anything is ready",
    ("GET", "/api/v1/health/ready"): "readiness is consumed by the orchestrator, not a user",
    ("GET", "/api/v1/health/dependencies"): "operations token, not a session permission",
    ("GET", "/api/v1/health/workers"): "operations token, not a session permission",
    ("GET", "/api/v1/operations/background-processing"): "operations token",
    ("GET", "/api/v1/operations/release-evidence"): "operations token",
    ("GET", "/api/v1/meta/release"): "static contract metadata, no actor involved",
    # FastAPI's own, and already absent in production:
    # `test_production_does_not_publish_openapi_or_interactive_docs` asserts they
    # 404 there. Listed rather than filtered out by pattern, because a filter
    # would also hide a real route somebody named `/docs`.
    ("GET", "/api/v1/openapi.json"): "generated contract; 404 in production",
    ("GET", "/api/v1/docs"): "interactive docs; 404 in production",
    ("POST", "/api/v1/auth/admin/login"): "authentication is what establishes an actor",
    ("POST", "/api/v1/auth/trader/login"): "authentication is what establishes an actor",
    ("GET", "/api/v1/auth/me"): "reads only the caller's own session",
    ("POST", "/api/v1/auth/logout"): "revokes only the caller's own session",
    ("POST", "/api/v1/auth/change-password"): (
        "changes only the caller's own credential, and the caller comes from the session "
        "rather than the body — there is no id to authorise against. The presence check is "
        "the current password, not a grant"
    ),
    ("GET", "/api/v1/auth/sessions"): "auth.session.read_own is implied by ownership",
    ("POST", "/api/v1/auth/sessions/{session_id}/revoke"): "own session; scoped by ownership",
    # Ownership-scoped, not permission-scoped. A trader resolves no permissions
    # at all (doc 04:405), so `requires(...)` has nothing to check; the guard is
    # ActorContext.trader_id, and tests/integration/test_trader_isolation.py is
    # what proves it bites.
    # Re-proving presence is not an entitlement, so there is no permission to
    # declare. What it needs is a session, which the actor dependency supplies;
    # the purpose and resource bindings are what stop it authorising anything
    # other than the one action it was obtained for.
    ("POST", "/api/v1/auth/reauthenticate"): "raises assurance; grants nothing",
    # M0 slice A2, and the same argument one person further along: this proves a *second* human
    # was present, so it grants even less than the route above — the presenter is not the person
    # whose password is checked, and the context it issues authorises nothing on its own.
    #
    # **A permission here would be the wrong question and a dangerous one.** `requires(...)` asks
    # "may the caller do this", and the caller is a preparer who is by definition not entitled to
    # approve. Whether the *named approver* may approve is read from the approver's own roles
    # inside the correction command, where `_refuse_an_approver_without_the_grant` has always done
    # it. Guarding this route on `payment_publication.correct` would have demanded the caller hold
    # the approver's grant, which is POL-002's split inverted.
    (
        "POST",
        "/api/v1/auth/admin/approver-reauthenticate",
    ): "proves a second human was present; grants nothing, and the caller is not the subject",
    # M11 slice 1. `permission_catalog.yaml` contains no notification permission — not for a
    # trader, not for an accountant, not for the manager — and `declare()` refuses a name the
    # catalogue does not hold, so `requires("notification.read_own")` would not have imported.
    #
    # Inventing one would be a governance act rather than an implementation, and it would also be
    # the wrong shape: a permission answers "may this kind of person do this", and the question
    # here is "is this message addressed to you". That is `recipient_actor_id`, which
    # `app/notifications/reading.py` takes as a keyword argument so no caller can omit it.
    ("GET", "/api/v1/notifications"): (
        "scoped to the caller's own recipient row; the catalogue holds no notification "
        "permission and inventing one would be a governance act"
    ),
    ("POST", "/api/v1/notifications/{notification_id}/mark-read"): (
        "acts only on a notification addressed to the caller; somebody else's is 404"
    ),
    ("POST", "/api/v1/notifications/mark-all-read"): (
        "the recipient predicate is in the UPDATE itself, so there is no id to authorise against"
    ),
    # M11 Screens slice 2. The queue index, and a different kind of unguarded from the ones above:
    # this one has grants to check and checks them **per entry** rather than at the door.
    #
    # A queue appears in the response only if the caller holds that queue's own permission, which
    # `summarise_queues` has applied since slice 7. So the door does not need a grant, and there is
    # no grant it could correctly ask for: a caller holding nothing receives `items: []`, which is
    # the true answer rather than a refusal.
    #
    # `report.read` was the candidate and is the wrong one. `permission_catalog.yaml` gives it to
    # accountant, manager, business_admin and read_only_auditor — **not** to `warehouse_operator`
    # (three queues, `gold_sale.dispatch`) or `technical_admin` (one, `file.quarantine_review`).
    # Guarding the index by it would refuse the two roles whose entire working day is a queue.
    ("GET", "/api/v1/queues"): (
        "no grant decides whether a person may ask which queues are theirs; each entry is "
        "filtered by that queue's own permission, so a caller holding none receives an empty list "
        "rather than a 403"
    ),
    ("GET", "/api/v1/me/trader/profile"): "ownership-scoped to the caller's own trader",
    ("PATCH", "/api/v1/me/trader/profile"): "ownership-scoped; allowlist excludes identity",
    # Public by design (`05_API_Specification.md:890`): there is no actor yet, and
    # establishing one is what the endpoint is for. Guarded by a network rate
    # limit and by revealing nothing, not by a permission.
    ("POST", "/api/v1/traders/register"): "public application; rate-limited",
    # The far side of an administrative reset. Unauthenticated by necessity rather than by
    # choice: `recovery_required` refuses every action except recovery, so the account
    # cannot hold a session to present and there is nothing to check a permission against.
    # What stands in for a guard is the temporary credential the administrator set, a rate
    # limit on both the identifier and the network, and one generic refusal for every
    # reason — so the route reveals nothing about which accounts have been reset.
    ("POST", "/api/v1/auth/admin/recover-password"): (
        "completes a recovery; the account cannot act, so it holds no session to "
        "authorise against. Rate-limited on both axes, one refusal for every reason"
    ),
    # Trader password recovery: the same reasoning on the other audience, plus the request
    # that starts it. The request changes no credential — it only puts the contact in the
    # centre's queue — and answers identically whether the number is a customer or not.
    ("POST", "/api/v1/auth/trader/recovery-requests"): (
        "a forgotten-password request; the caller cannot sign in, which is why they ask. "
        "Changes no credential, answers identically for every number, rate-limited"
    ),
    ("POST", "/api/v1/auth/trader/recover-password"): (
        "completes a trader recovery; the account cannot act, so it holds no session to "
        "authorise against. Rate-limited on both axes, one refusal for every reason"
    ),
    ("POST", "/api/v1/center-profile/rename"): (
        "M2's exemplar command. Guarded, but by an operations token rather than a session "
        "permission — `Depends(require_operations_access)`, the same mechanism the "
        "/operations routes use. It belongs in this allowlist, which is about permission "
        "guarding, and it is not an open route. "
        "The reason here used to read 'slice 8 gives it settings.manage'. That was written "
        "in M3 (commit b8b30a3) and meant M3's slice 8; M5's slice 8 has since merged, and "
        "reading it as a kept promise would be wrong twice over, because settings.manage is "
        "not a permission the approved catalogue contains — it holds settings.bank.read, "
        "settings.bank.manage and settings.feature_flags.manage, and the RBAC seed grants "
        "none of them to any role, so declare() would have raised UnknownPermission at "
        "import and the promise was never implementable as written. "
        "Recorded rather than fixed: choosing which settings permission a rename requires, "
        "for a route no seeded role could then reach, is an owner decision about the "
        "operations surface and not M5's to make. test_the_allowlist_names_only_routes_that_"
        "exist cannot catch a stale reason, which is why the reason is now the truth."
    ),
}


def permission_alternatives(route: object) -> list[set[str]]:
    """One set per guard, and each set is an **alternative** rather than a conjunction.

    A route's guards compose with AND — every dependency must pass — while the permissions
    *inside* one guard compose with OR. `requires(declare(x))` admits only a holder of `x`, so its
    set is `{x}`. `owned_or_permitted` and `either_cancellation_permission` each admit a holder of
    either of two, so their sets have two members and neither member is individually required.

    **The grouping is the whole information, and flattening it loses the distinction that
    matters.** Until G-5 every guard held exactly one permission, so a flat set could not be wrong;
    the moment a route admitted either of two, "the route mentions a manager-only permission" and
    "the route requires one" stopped being the same claim, and M6's prohibition is about the
    second.
    """

    groups: list[set[str]] = []
    dependant = getattr(route, "dependant", None)
    for dependency in getattr(dependant, "dependencies", []) or []:
        call = getattr(dependency, "call", None)
        group = {
            value.cell_contents
            for value in getattr(call, "__closure__", None) or ()
            if isinstance(value.cell_contents, str)
            and value.cell_contents in APPROVED_PERMISSIONS
        }
        if group:
            groups.append(group)
    return groups


def declared_permissions(route: object) -> set[str]:
    """Every permission a route names, whether required or merely admitted."""

    found: set[str] = set()
    for group in permission_alternatives(route):
        found |= group
    return found


def guards_admitting_only(route: object, restricted: frozenset[str]) -> list[set[str]]:
    """Guards a caller cannot pass without holding one of `restricted`. Empty means reachable.

    The predicate every "role X must still be able to reach this" prohibition actually wants, and
    it is **not** "the route names one of these". A guard offends when *every* alternative it
    offers is restricted, because that is when holding none of them ends the request.

    Two readings this replaces, both of which are wrong in one direction:

    - *Names one* — fails on `either_cancellation_permission`, which admits a manager-only grant
      as an **alternative** to an accountant's. An accountant reaches that handler holding only
      `cancel_draft`, so the prohibition holds and a mention-based gate would say otherwise.
    - *Requires one* (a permission alone in its guard) — passes a guard offering a choice between
      two restricted permissions, where the caller is refused whichever they lack. `{approve,
      reject}` is the shape, and `test_a_guard_offering_only_manager_grants_is_caught` is the
      control that this reading catches it.
    """

    return [
        group for group in permission_alternatives(route) if group and group <= restricted
    ]


def routes_of(app: object) -> list[tuple[str, str, object]]:
    """Every concrete `/api/v1` route, with its dependency graph.

    Three things about this FastAPI version make a flat read wrong, and each one
    on its own would have made the gate vacuous:

    1. `include_router` stores a private `_IncludedRouter` wrapper, not the
       routes. `app.routes` and `api_v1_router.routes` both show wrappers plus the
       two docs routes.
    2. The real `APIRoute` objects hang off `wrapper.original_router.routes`.
    3. Their `path` is **unprefixed** — `/health/live`, not `/api/v1/health/live`.
       The prefix lives on `wrapper.include_context.prefix` and has to be
       accumulated during the descent.

    Missing (3) is what made the first working version return two routes: every
    endpoint was found and then filtered out for not starting with `/api/v1`.

    None of this is public API, which is exactly why
    `test_the_route_reader_finds_the_real_endpoints` pins a floor and a known
    path. A FastAPI upgrade that changes the structure fails the gate loudly
    rather than quietly checking nothing.
    """

    found: list[tuple[str, str, object]] = []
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
            found.append((method, full, node))

    walk(app, "")
    return found


@pytest.fixture
def api_routes_list(app_factory: Any) -> list[tuple[str, str, object]]:
    app, _runtime, _settings = app_factory()
    return routes_of(app)


class TestInlinedCatalogue:
    def test_the_inlined_copy_matches_the_approved_catalogue(self) -> None:
        """The copy exists because docs/ is not in the image; this keeps it honest."""

        catalogue = {entry.code for entry in permissions()}

        assert catalogue == APPROVED_PERMISSIONS, (
            "the inlined permission list has drifted from "
            "docs/governance/permission_catalog.yaml. Missing: "
            f"{sorted(catalogue - APPROVED_PERMISSIONS)}; extra: "
            f"{sorted(APPROVED_PERMISSIONS - catalogue)}"
        )

    def test_the_copy_is_not_empty(self) -> None:
        """Guard the guard: two empty sets are equal."""

        assert len(APPROVED_PERMISSIONS) > 100

    def test_no_deprecated_alias_is_declarable(self) -> None:
        """SEC-PERM-001's other half.

        Doc 05's spellings map to canonical targets but must not themselves be
        declarable: `payment_batch.approve` names a mutable container where
        `payment_batch_version.approve` names the exact version reviewed, and an
        approval bound to the container can outlive the content it approved.
        """

        for alias in deprecated_aliases():
            assert alias not in APPROVED_PERMISSIONS, (
                f"{alias} is a deprecated document-05 spelling and must not be declarable"
            )
            with pytest.raises(UnknownPermission):
                declare(alias)


class TestDeclare:
    def test_a_typo_fails_immediately(self) -> None:
        """SEC-PERM-003.

        At declare time rather than at request time: a route declaring
        `payment_batch.aprove` would otherwise deny every caller silently, and the
        symptom — "the manager cannot approve" — points at the grant rather than
        at the typo.
        """

        with pytest.raises(UnknownPermission, match="aprove"):
            declare("payment_batch_version.aprove")

    def test_a_known_permission_passes_through(self) -> None:
        assert declare("role.manage") == "role.manage"


class TestRouteDeclarations:
    def test_every_route_declares_a_permission_or_is_listed(
        self, api_routes_list: list[tuple[str, str, object]]
    ) -> None:
        """SEC-PERM-004. The omission is a build failure, not a review finding."""

        undeclared = [
            f"{method} {path}"
            for method, path, route in api_routes_list
            if not declared_permissions(route) and (method, path) not in UNGUARDED_ROUTES
        ]

        assert undeclared == [], (
            "these routes declare no permission and are not on the explicit "
            f"allowlist: {undeclared}. Either declare one with `requires(...)` or "
            "add an entry to UNGUARDED_ROUTES saying why it needs none."
        )

    def test_the_allowlist_names_only_routes_that_exist(
        self, api_routes_list: list[tuple[str, str, object]]
    ) -> None:
        """Guard the guard: a stale entry silently exempts nothing, forever.

        And worse, it would go on looking like a considered decision — a renamed
        route would drop out of the gate entirely while its old name sat here
        reading as though it had been thought about.
        """

        live = {(method, path) for method, path, _ in api_routes_list}
        stale = sorted(
            f"{method} {path}" for method, path in UNGUARDED_ROUTES if (method, path) not in live
        )

        assert stale == [], f"allowlist entries for routes that no longer exist: {stale}"

    def test_the_route_reader_finds_the_real_endpoints(
        self, api_routes_list: list[tuple[str, str, object]]
    ) -> None:
        """Guard the guard: a flat pass over the router sees only wrappers.

        FastAPI nests each included router, so the first version of this reader
        returned nothing and every assertion above passed vacuously. Pinning a
        floor and a known path means that failure mode is loud.
        """

        routes = api_routes_list
        paths = {path for _, path, _ in routes}

        assert len(routes) >= 14, f"only {len(routes)} routes found; the reader is not recursing"
        assert "/api/v1/auth/admin/login" in paths

    def test_the_gate_can_see_a_declaration(self) -> None:
        """Guard the guard, the other way.

        If `declared_permissions` always returned an empty set, the gate above
        would still pass for every allowlisted route and quietly stop checking
        the rest. This requires the reader to find at least one real declaration,
        so the mechanism is proved rather than assumed.
        """

        from app.api.v1.auth import requires
        from fastapi import APIRouter

        probe = APIRouter()

        @probe.get("/probe", dependencies=[requires("role.read")])
        def _handler() -> None: ...

        found = {permission for route in probe.routes for permission in declared_permissions(route)}

        assert found == {"role.read"}, (
            "the declaration reader found nothing on a route that declares "
            "role.read, so the gate above is vacuous"
        )
