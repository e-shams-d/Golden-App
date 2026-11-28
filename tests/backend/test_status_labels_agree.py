"""Every status a person can be shown has a reviewed Persian label, compared to the catalogue.

`paymentRequestStatusLabel` and `goldOrderStatusLabel` in `packages/localization/src/messages.ts`
fall back to the raw value when a status has no `requestStatus.*` or `goldStatus.*` key. The
fallback is deliberate — a value the server adds later stays visible rather than mistranslated —
and it is also why a missing label fails nothing: the status simply reaches a goldsmith as
`sent_to_bank`. Until the trader mobile pass, six of seventeen payment-request statuses and none
of eighteen gold-order statuses had one, so the trader's request list showed a code for every
request past approval and the gold list showed nothing but codes.

The catalogue is the list to compare against because it is the one
`test_status_catalogue_drift.py` holds the database's CHECK constraints to: a status the server
can write is in it. Read as text on the TypeScript side, for the reason
`test_weight_units_agree.py` gives — the TypeScript is not importable from pytest, and a test
that checked only the Python half would pass against exactly the state this is written for.

Covers: the two status vocabularies a trader reads, against `docs/governance/status_catalog.yaml`.
"""

from __future__ import annotations

import pathlib
import re

import pytest
import yaml

REPOSITORY_ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOGUE = REPOSITORY_ROOT / "docs" / "governance" / "status_catalog.yaml"
MESSAGES = REPOSITORY_ROOT / "packages" / "localization" / "src" / "messages.ts"

# The catalogue's aggregate, the key prefix in messages.ts, the function that reads that prefix,
# and one status the sweep must contain before it can mean anything.
VOCABULARIES = [
    pytest.param(
        "payment_request",
        "requestStatus",
        "paymentRequestStatusLabel",
        "sent_to_bank",
        id="payment_request",
    ),
    pytest.param(
        "gold_sale_order",
        "goldStatus",
        "goldOrderStatusLabel",
        "waiting_for_incoming_payment",
        id="gold_sale_order",
    ),
]


def _catalogued(aggregate: str) -> list[str]:
    document = yaml.safe_load(CATALOGUE.read_text(encoding="utf-8"))
    return [state["canonical"] for state in document["aggregates"][aggregate]["states"]]


def _labelled(source: str, prefix: str) -> set[str]:
    pattern = rf'^\s*"{re.escape(prefix)}\.([a-z_]+)":'
    return set(re.findall(pattern, source, flags=re.MULTILINE))


@pytest.mark.parametrize(("aggregate", "prefix", "reader", "subject"), VOCABULARIES)
def test_every_catalogued_status_has_a_reviewed_label(
    aggregate: str, prefix: str, reader: str, subject: str
) -> None:
    """Equality, and each direction fails for its own reason."""

    statuses = _catalogued(aggregate)
    # The subject first. A sweep over a set that lacks the status it was written for passes
    # for ever, and a renamed aggregate would otherwise look like a catalogue with no gaps.
    assert subject in statuses, (
        f"`{subject}` is not among the catalogue's {aggregate} statuses {statuses}; this test "
        "is comparing against the wrong list"
    )

    source = MESSAGES.read_text(encoding="utf-8")
    # The prefix compared here must be the one the label function looks up, or the keys this
    # test counts are keys nothing reads.
    assert f"export function {reader}(" in source, f"`{reader}` is gone from {MESSAGES.name}"
    assert f"`{prefix}.${{status}}`" in source, (
        f"`{reader}` no longer reads `{prefix}.${{status}}`; move this test's prefix with it"
    )

    labelled = _labelled(source, prefix)
    missing = [status for status in statuses if status not in labelled]
    assert not missing, (
        f"{missing} can be written by the server and have no `{prefix}.*` label, so `{reader}` "
        "shows the code itself to the person reading the screen. Add a reviewed Persian label."
    )

    unknown = sorted(labelled - set(statuses))
    assert not unknown, (
        f"`{prefix}` labels {unknown}, which the catalogue does not have — a typo that leaves the "
        "real status unlabelled, or a label for a status that was renamed."
    )
