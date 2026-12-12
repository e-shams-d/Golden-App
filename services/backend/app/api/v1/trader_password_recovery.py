"""The centre's side of trader password recovery: the queue, the reset, the dismissal.

The trader's side — asking, and choosing a new password — is two public routes in
`auth.py`. These three are staff routes and each is guarded.

**Permissions reuse the trader grants rather than adding one.** Reading the queue is
`trader.read`, which every role that sees traders already holds. Resetting and dismissing are
`trader.suspend`: both decide whether a trader contact can act right now, which is exactly the
authority suspension carries, and the roles holding it (`manager`, `business_admin`) are the
ones a centre would trust to verify a caller. A dedicated permission would need a seeding
migration and an owner decision on who holds it; this can be split later without changing a
route's shape.

**`If-Match` on both writes.** Two staff members working the queue at once must not both reset
the same contact — the second would overwrite the temporary password the first has just read
out over the phone. The version is in the list response, so the screen needs no second read.

Covers: API-PWD-002 (trader audience).
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.api.contract import VALIDATION_ERROR_RESPONSE
from app.api.dependencies import get_runtime, get_settings
from app.api.v1.auth import authenticated_actor, requires
from app.audit.redaction import RedactionPolicy
from app.audit.writer import AuditActor, AuditContext
from app.commands.trader_password_recovery import (
    RequestDismissal,
    TraderPasswordReset,
    TraderStateChanged,
    dismiss_request,
    reset_trader_password,
)
from app.core.config import Settings
from app.core.errors import (
    ErrorEnvelope,
    NotFoundError,
    PreconditionRequiredError,
    VersionConflictError,
)
from app.core.request_context import get_request_id
from app.core.runtime import RuntimeServices
from app.core.time import utc_now
from app.db.models.identity import TraderUser
from app.db.models.trader import Trader
from app.security.actor import ActorContext
from app.security.passwords import Argon2Parameters
from app.security.permissions import declare

router = APIRouter(prefix="/trader-password-recovery", tags=["traders"])

RECOVERY_REDACTION = RedactionPolicy(mask_iban=True)

READ_RESPONSES: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorEnvelope, "description": "No valid session."},
    403: {"model": ErrorEnvelope, "description": "Permission denied."},
    **VALIDATION_ERROR_RESPONSE,
}

WRITE_RESPONSES: dict[int | str, dict[str, object]] = {
    **READ_RESPONSES,
    400: {"model": ErrorEnvelope, "description": "The request violates a business rule."},
    404: {"model": ErrorEnvelope, "description": "No such trader contact."},
    412: {"model": ErrorEnvelope, "description": "The If-Match value is stale."},
    428: {"model": ErrorEnvelope, "description": "If-Match is missing."},
}


class RecoveryRequestView(BaseModel):
    """Who is waiting, since when, and the number staff must call back.

    Never the password hash or the lockout counters. The phone number is shown because
    verifying the caller *is* calling it — the whole control depends on staff dialling the
    number on record rather than one the caller offers.
    """

    model_config = ConfigDict(extra="forbid")

    trader_user_id: uuid.UUID
    trader_id: uuid.UUID
    trader_display_name: str
    full_name: str
    phone_number: str
    status: str
    requested_at: datetime
    record_version: int


class RecoveryRequestListResponse(BaseModel):
    """Unpaged, like `listTraders`: at most one open request per contact of one centre."""

    model_config = ConfigDict(extra="forbid")

    requests: list[RecoveryRequestView]


class TraderPasswordResetRequest(BaseModel):
    """The temporary password is chosen by staff — the screen generates it — and read out to
    the trader on the verifying call. Nothing comes back."""

    model_config = ConfigDict(extra="forbid")

    new_password: str = Field(min_length=1, max_length=1024)
    reason: str = Field(min_length=1, max_length=1000)


class DismissRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=1, max_length=1000)


class TraderStateChangeResponse(BaseModel):
    """The same shape for both writes, and no field a credential could go into."""

    model_config = ConfigDict(extra="forbid")

    trader_user_id: uuid.UUID
    status: str
    record_version: int
    sessions_revoked: int


def _audit_pair(actor: ActorContext) -> tuple[AuditActor, AuditContext]:
    return (
        AuditActor(
            actor_type=actor.actor_type.value,
            actor_id=actor.actor_id,
            role_snapshot=tuple(sorted(actor.roles)),
            session_id=actor.session_id,
            authentication_assurance=actor.auth_level,
        ),
        AuditContext(request_id=get_request_id()),
    )


def _expected_version(if_match: str | None) -> int:
    if if_match is None:
        raise PreconditionRequiredError("If-Match")
    cleaned = if_match.strip().strip('"')
    if not cleaned.startswith("rv-") or not cleaned[3:].isdigit():
        raise VersionConflictError()
    return int(cleaned[3:])


def _respond(result: TraderStateChanged, response: Response) -> TraderStateChangeResponse:
    response.headers["ETag"] = f'"rv-{result.record_version}"'
    return TraderStateChangeResponse(
        trader_user_id=result.trader_user_id,
        status=result.status,
        record_version=result.record_version,
        sessions_revoked=result.sessions_revoked,
    )


@router.get(
    "",
    response_model=RecoveryRequestListResponse,
    operation_id="listTraderRecoveryRequests",
    summary="Trader contacts waiting for the centre to reset a forgotten password.",
    responses=READ_RESPONSES,
    dependencies=[requires(declare("trader.read"))],
)
def list_recovery_requests(
    actor: Annotated[ActorContext, Depends(authenticated_actor)],
    runtime: Annotated[RuntimeServices, Depends(get_runtime)],
) -> RecoveryRequestListResponse:
    """Oldest first: the person who has waited longest is called back first."""

    del actor
    with runtime.uow_factory() as uow:
        rows = uow.session.execute(
            select(TraderUser, Trader.display_name)
            .join(Trader, Trader.id == TraderUser.trader_id)
            .where(TraderUser.recovery_requested_at.is_not(None))
            .order_by(TraderUser.recovery_requested_at, TraderUser.id)
        ).all()
        rendered = [_view(contact, display_name) for contact, display_name in rows]
        uow.rollback()
    return RecoveryRequestListResponse(requests=rendered)


@router.get(
    "/{trader_user_id}",
    response_model=RecoveryRequestView,
    operation_id="getTraderRecoveryRequest",
    summary="Read one waiting request, with the ETag the reset and dismissal need.",
    responses={**READ_RESPONSES, 404: WRITE_RESPONSES[404]},
    dependencies=[requires(declare("trader.read"))],
)
def get_recovery_request(
    trader_user_id: uuid.UUID,
    response: Response,
    actor: Annotated[ActorContext, Depends(authenticated_actor)],
    runtime: Annotated[RuntimeServices, Depends(get_runtime)],
) -> RecoveryRequestView:
    """The screen re-reads here just before acting, so the precondition it sends is one request
    old rather than one page old — the same habit `/admin-users` follows. A contact with no open
    request is a 404: there is nothing waiting to act on."""

    del actor
    with runtime.uow_factory() as uow:
        row = uow.session.execute(
            select(TraderUser, Trader.display_name)
            .join(Trader, Trader.id == TraderUser.trader_id)
            .where(TraderUser.id == trader_user_id)
            .where(TraderUser.recovery_requested_at.is_not(None))
        ).first()
        if row is None:
            raise NotFoundError()
        rendered = _view(row[0], row[1])
        uow.rollback()

    response.headers["ETag"] = f'"rv-{rendered.record_version}"'
    return rendered


def _view(contact: TraderUser, display_name: str) -> RecoveryRequestView:
    return RecoveryRequestView(
        trader_user_id=contact.id,
        trader_id=contact.trader_id,
        trader_display_name=display_name,
        full_name=contact.full_name,
        phone_number=contact.phone_number,
        status=contact.status,
        requested_at=_requested_at(contact),
        record_version=contact.record_version,
    )


def _requested_at(contact: TraderUser) -> datetime:
    # The query filters on `IS NOT NULL`; this narrows the type for the checker.
    assert contact.recovery_requested_at is not None
    return contact.recovery_requested_at


@router.post(
    "/{trader_user_id}/password-reset",
    response_model=TraderStateChangeResponse,
    operation_id="resetTraderPassword",
    summary="Set a trader contact's temporary password and require recovery.",
    responses=WRITE_RESPONSES,
    dependencies=[requires(declare("trader.suspend"))],
)
def reset_password(
    trader_user_id: uuid.UUID,
    payload: TraderPasswordResetRequest,
    response: Response,
    actor: Annotated[ActorContext, Depends(authenticated_actor)],
    runtime: Annotated[RuntimeServices, Depends(get_runtime)],
    settings: Annotated[Settings, Depends(get_settings)],
    if_match: Annotated[str | None, Header(alias="If-Match")] = None,
) -> TraderStateChangeResponse:
    """Only after staff have called the registered number back and spoken to its owner.

    The route cannot check that a call happened; the `reason` is where staff record it, and
    the audit row names who did the reset.
    """

    expected = _expected_version(if_match)
    audit_actor, context = _audit_pair(actor)
    with runtime.uow_factory() as uow:
        result = reset_trader_password(
            TraderPasswordReset(
                trader_user_id=trader_user_id,
                expected_record_version=expected,
                new_password=payload.new_password,
                reason=payload.reason,
            ),
            session=uow.session,
            actor=audit_actor,
            context=context,
            policy=RECOVERY_REDACTION,
            parameters=Argon2Parameters.from_settings(settings),
            password_max_length=settings.password_max_length,
            now=utc_now(),
        )
        uow.commit()
    return _respond(result, response)


@router.post(
    "/{trader_user_id}/dismiss",
    response_model=TraderStateChangeResponse,
    operation_id="dismissTraderRecoveryRequest",
    summary="Close a recovery request without resetting anything. Reason required.",
    responses=WRITE_RESPONSES,
    dependencies=[requires(declare("trader.suspend"))],
)
def dismiss(
    trader_user_id: uuid.UUID,
    payload: DismissRequest,
    response: Response,
    actor: Annotated[ActorContext, Depends(authenticated_actor)],
    runtime: Annotated[RuntimeServices, Depends(get_runtime)],
    if_match: Annotated[str | None, Header(alias="If-Match")] = None,
) -> TraderStateChangeResponse:
    expected = _expected_version(if_match)
    audit_actor, context = _audit_pair(actor)
    with runtime.uow_factory() as uow:
        result = dismiss_request(
            RequestDismissal(
                trader_user_id=trader_user_id,
                expected_record_version=expected,
                reason=payload.reason,
            ),
            session=uow.session,
            actor=audit_actor,
            context=context,
            policy=RECOVERY_REDACTION,
            now=utc_now(),
        )
        uow.commit()
    return _respond(result, response)
