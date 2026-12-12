"""Password recovery for trader contacts, with the centre in the loop.

Three commands, one per step, none of them committing — the route owns the boundary, as
every command in this codebase does.

1. **A trader asks** (`request_recovery`). Public and unauthenticated. The phone number is
   looked up and, when it belongs to a contact who could use a new password, the request is
   put on that contact's row. The caller is told the same thing either way.
2. **Staff verify and reset** (`reset_trader_password`). A staff member calls the number the
   platform already holds — never one the caller offers — and, once satisfied, sets a
   temporary password. The account moves to `recovery_required`, every session ends, and the
   request leaves the queue.
3. **The trader chooses their own** (`recover_trader_password`). The temporary password alone
   never signs anybody in: `recovery_required` refuses authentication, and this command is the
   only exit. It ends with the account `active` and the person signing in normally.

This is the staff flow (`admin_user_state.reset_admin_password` and
`recover_admin_password`) on the other audience, with step 1 added because a trader has no
colleague down the corridor to ask.

**No SMS, by decision.** The platform has no approved message provider (PRD and
architecture doc both defer one), so verification is a phone call from the centre to the
registered number. When a provider is approved, a one-time code can replace step 2 without
changing steps 1 or 3.

**Why the request answers identically.** `POST /traders/register` set this rule for the
trader surface: a public endpoint that told a caller whether a phone number is a customer
would be a membership oracle for the centre's client list. The same applies here, more so,
because this endpoint is also a way to learn which accounts are about to be reset.

Covers: API-PWD-002, SEC-ACCT-003 (trader audience).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, cast

from sqlalchemy import CursorResult, select, update
from sqlalchemy.orm import Session

from app.audit.redaction import RedactionPolicy
from app.audit.registry import (
    DISMISS_TRADER_RECOVERY_REQUEST,
    RECOVER_TRADER_PASSWORD,
    RESET_TRADER_PASSWORD,
    CommandNames,
)
from app.audit.writer import AuditActor, AuditContext, AuditEntry, AuditWriter
from app.core.errors import BusinessRuleViolationError, NotFoundError
from app.db.concurrency import compare_and_swap
from app.db.models.identity import TraderUser
from app.db.models.session_and_security import AuthSession
from app.security import account_state, passwords
from app.security.account_state import AccountAction
from app.security.identifiers import InvalidIdentifier, normalize_mobile
from app.security.passwords import Argon2Parameters

METADATA_SCHEMA = "audit.metadata"
METADATA_VERSION = 1

# What lands on `auth_sessions.revocation_reason`. Distinct from the staff reasons so an
# investigator can tell which audience's flow ended a session.
RESET_REVOCATION = "trader_password_reset_by_center"
RECOVERY_REVOCATION = "trader_credential_recovered"

# The account states a reset is meaningful for. `suspended` is excluded on purpose: a reset
# moves the account to `recovery_required`, and then to `active` on recovery, so resetting a
# suspended contact would quietly lift a suspension somebody decided on. Lifting it is a
# separate decision with its own record.
RESETTABLE_STATUSES: frozenset[str] = frozenset(
    {account_state.ACTIVE, account_state.RECOVERY_REQUIRED}
)


# --- 1. The request ----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class RequestOutcome:
    """For the event log only. The route answers the same thing whatever this says."""

    recorded: bool
    trader_user_id: uuid.UUID | None = None
    refusal: str | None = None


def request_recovery(phone_number: str, *, session: Session, now: datetime) -> RequestOutcome:
    """Put a recovery request on the contact's row, if there is a contact to help.

    A repeated request keeps the **first** time. The queue is ordered by how long somebody
    has been waiting, and a person who asked twice has not waited less.
    """

    try:
        phone = normalize_mobile(phone_number)
    except InvalidIdentifier:
        return RequestOutcome(recorded=False, refusal="invalid_identifier")

    contact = session.scalar(select(TraderUser).where(TraderUser.phone_number == phone))
    if contact is None:
        return RequestOutcome(recorded=False, refusal="unknown_phone_number")

    if contact.status not in RESETTABLE_STATUSES:
        # A suspended or deactivated contact cannot be helped by a new password, and
        # queueing them would put a request in front of staff that the reset refuses.
        return RequestOutcome(
            recorded=False, trader_user_id=contact.id, refusal=f"status_{contact.status}"
        )

    if contact.recovery_requested_at is None:
        contact.recovery_requested_at = now
        contact.updated_at = now
    return RequestOutcome(recorded=True, trader_user_id=contact.id)


# --- 2. The centre's decision --------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class TraderPasswordReset:
    trader_user_id: uuid.UUID
    expected_record_version: int
    new_password: str
    reason: str


@dataclass(frozen=True, slots=True)
class RequestDismissal:
    trader_user_id: uuid.UUID
    expected_record_version: int
    reason: str


@dataclass(frozen=True, slots=True)
class TraderStateChanged:
    """What staff may see afterwards. Never the credential, never a token."""

    trader_user_id: uuid.UUID
    status: str
    record_version: int
    sessions_revoked: int


def _load(session: Session, trader_user_id: uuid.UUID) -> TraderUser:
    contact = session.get(TraderUser, trader_user_id)
    if contact is None:
        raise NotFoundError()
    return contact


def _require_reason(reason: str, act: str) -> None:
    if not reason.strip():
        raise BusinessRuleViolationError(
            f"{act} requires a reason; a staff decision about somebody else's account is "
            "the act most in need of a recorded justification"
        )


def _revoke_sessions(
    session: Session, trader_user_id: uuid.UUID, reason: str, now: datetime
) -> int:
    result = cast(
        "CursorResult[Any]",
        session.execute(
            update(AuthSession)
            .where(AuthSession.trader_user_id == trader_user_id)
            .where(AuthSession.revoked_at.is_(None))
            .values(revoked_at=now, revocation_reason=reason, updated_at=now)
        ),
    )
    return result.rowcount


def _audit(
    session: Session,
    names: CommandNames,
    *,
    contact: TraderUser,
    policy: RedactionPolicy,
    record_version: int,
    previous_values: dict[str, Any],
    new_values: dict[str, Any],
    reason: str | None,
    sessions_revoked: int,
    actor: AuditActor,
    context: AuditContext,
    now: datetime,
) -> None:
    # No hashes on either side, the rule every credential command here follows: doc 12:383
    # keeps credential material out of readable records.
    AuditWriter(session, policy).record(
        AuditEntry(
            action=names.audit_action,
            outcome="success",
            metadata_schema=METADATA_SCHEMA,
            metadata_version=METADATA_VERSION,
            entity_type="trader_user",
            entity_id=contact.id,
            entity_record_version=record_version,
            previous_values=previous_values,
            new_values=new_values,
            reason=reason,
            occurred_at=now,
            metadata={"operation": names.audit_action, "sessions_revoked": sessions_revoked},
        ),
        actor=actor,
        context=context,
    )


def reset_trader_password(
    command: TraderPasswordReset,
    *,
    session: Session,
    actor: AuditActor,
    context: AuditContext,
    policy: RedactionPolicy,
    parameters: Argon2Parameters,
    password_max_length: int,
    now: datetime,
) -> TraderStateChanged:
    """Set a temporary credential, end every session, require recovery, clear the request.

    One transaction, for `reset_admin_password`'s reason: any of these writes without the
    others is a defect. A credential replaced without ending sessions leaves the old access
    working; a stamp bump without `recovery_required` leaves an account whose password
    somebody else knows and nothing making its owner change it.

    A request is **not** required. Staff may also reset a contact who phoned the centre
    directly; the queue is a convenience for the trader, not a precondition for the centre.
    """

    _require_reason(command.reason, "a reset")
    contact = _load(session, command.trader_user_id)

    if contact.status not in RESETTABLE_STATUSES:
        raise BusinessRuleViolationError(
            "only an active contact, or one already awaiting recovery, can be reset: a "
            "suspended contact would have its suspension lifted by the recovery, and a "
            "deactivated one cannot sign in with any credential"
        )

    previous = {
        "status": contact.status,
        "recovery_requested": contact.recovery_requested_at is not None,
    }
    new_stamp = contact.security_stamp_version + 1

    outcome = compare_and_swap(
        session,
        TraderUser,
        entity_id=contact.id,
        expected_version=command.expected_record_version,
        values={
            "password_hash": passwords.hash_password(
                command.new_password, parameters, max_length=password_max_length
            ),
            "password_changed_at": now,
            "security_stamp_version": new_stamp,
            "status": account_state.RECOVERY_REQUIRED,
            # Cleared so the person does not arrive at their recovery already locked by the
            # failed attempts that made them ask for help.
            "failed_login_count": 0,
            "locked_until": None,
            "recovery_requested_at": None,
        },
    )

    revoked = _revoke_sessions(session, contact.id, RESET_REVOCATION, now)

    _audit(
        session,
        RESET_TRADER_PASSWORD,
        contact=contact,
        policy=policy,
        record_version=outcome.new_version,
        previous_values=previous,
        new_values={"status": account_state.RECOVERY_REQUIRED, "recovery_requested": False},
        reason=command.reason,
        sessions_revoked=revoked,
        actor=actor,
        context=context,
        now=now,
    )

    session.refresh(contact)
    return TraderStateChanged(
        trader_user_id=contact.id,
        status=contact.status,
        record_version=contact.record_version,
        sessions_revoked=revoked,
    )


def dismiss_request(
    command: RequestDismissal,
    *,
    session: Session,
    actor: AuditActor,
    context: AuditContext,
    policy: RedactionPolicy,
    now: datetime,
) -> TraderStateChanged:
    """Take a request off the queue without resetting anything.

    For the request staff could not verify — nobody answered the registered number, or the
    person who did answer had not asked. The account is untouched; its owner can still sign
    in with the password they have.
    """

    _require_reason(command.reason, "dismissing a request")
    contact = _load(session, command.trader_user_id)

    if contact.recovery_requested_at is None:
        raise BusinessRuleViolationError("this contact has no open recovery request")

    outcome = compare_and_swap(
        session,
        TraderUser,
        entity_id=contact.id,
        expected_version=command.expected_record_version,
        values={"recovery_requested_at": None},
    )

    _audit(
        session,
        DISMISS_TRADER_RECOVERY_REQUEST,
        contact=contact,
        policy=policy,
        record_version=outcome.new_version,
        previous_values={"recovery_requested": True},
        new_values={"recovery_requested": False},
        reason=command.reason,
        sessions_revoked=0,
        actor=actor,
        context=context,
        now=now,
    )

    session.refresh(contact)
    return TraderStateChanged(
        trader_user_id=contact.id,
        status=contact.status,
        record_version=contact.record_version,
        sessions_revoked=0,
    )


# --- 3. The trader's own password ----------------------------------------------------------


@dataclass(frozen=True, slots=True)
class TraderRecoveryAttempt:
    phone_number: str
    current_password: str
    new_password: str


@dataclass(frozen=True, slots=True)
class TraderRecoveryOutcome:
    """`refusal` is for `auth_events` only; the route renders one generic failure."""

    succeeded: bool
    refusal: str | None = None
    sessions_revoked: int = 0


def recover_trader_password(
    attempt: TraderRecoveryAttempt,
    *,
    session: Session,
    policy: RedactionPolicy,
    parameters: Argon2Parameters,
    password_max_length: int,
    actor: AuditActor,
    context: AuditContext,
    now: datetime,
) -> TraderRecoveryOutcome:
    """Verify the temporary credential, set the chosen one, return the account to `active`.

    Mirrors `recover_admin_password` line for line, keyed on the phone number instead of a
    username. No session is issued: recovery ends with a normal sign-in, the only shape in
    which a credential somebody else chose never becomes access on its own.
    """

    try:
        phone = normalize_mobile(attempt.phone_number)
    except InvalidIdentifier:
        return TraderRecoveryOutcome(succeeded=False, refusal="invalid_identifier")

    contact = session.scalar(select(TraderUser).where(TraderUser.phone_number == phone))
    if contact is None:
        return TraderRecoveryOutcome(succeeded=False, refusal="unknown_phone_number")

    refusal = account_state.refusal_for(
        contact.status, contact.locked_until, now, AccountAction.RECOVER
    )
    if refusal is not None:
        # `RECOVERY_NOT_APPLICABLE` is the one that matters: an `active` account has nothing
        # to recover from, and allowing it would let anybody holding a working password
        # drive their own account into a state only the centre can create.
        return TraderRecoveryOutcome(succeeded=False, refusal=refusal.value)

    verification = passwords.verify_password(
        contact.password_hash,
        attempt.current_password,
        parameters,
        max_length=password_max_length,
    )
    if not verification.is_valid:
        return TraderRecoveryOutcome(succeeded=False, refusal="wrong_password")

    previous_status = contact.status
    new_stamp = contact.security_stamp_version + 1

    contact.password_hash = passwords.hash_password(
        attempt.new_password, parameters, max_length=password_max_length
    )
    contact.password_changed_at = now
    contact.security_stamp_version = new_stamp
    contact.updated_at = now
    contact.status = account_state.ACTIVE
    contact.failed_login_count = 0
    contact.locked_until = None
    contact.recovery_requested_at = None

    # Again, although the reset already ended them: a recovery can happen long after the
    # reset, and this command cannot bound what happened in between.
    revoked = _revoke_sessions(session, contact.id, RECOVERY_REVOCATION, now)

    _audit(
        session,
        RECOVER_TRADER_PASSWORD,
        contact=contact,
        policy=policy,
        record_version=contact.record_version,
        previous_values={"status": previous_status},
        new_values={"status": account_state.ACTIVE, "security_stamp_version": new_stamp},
        reason=None,
        sessions_revoked=revoked,
        actor=actor,
        context=context,
        now=now,
    )

    return TraderRecoveryOutcome(succeeded=True, sessions_revoked=revoked)
