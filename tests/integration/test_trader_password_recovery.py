"""Trader password recovery: the request, the centre's reset, and the trader's own password.

Against a real database, because every claim here is about rows: a queue entry that appears
and disappears, sessions that end with a reason, a status that moves to `recovery_required`
and back, and a temporary password that never signs anybody in on its own.

**The floor is asserted before the act**, as in `test_admin_user_state.py`: "every session was
revoked" says nothing unless somebody counted them first.

Covers: API-PWD-002, SEC-ACCT-003 (trader audience).
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from alembic_runner import run_alembic
from bootstrap_replay import RuntimeIdentities

pytestmark = pytest.mark.integration

PASSWORD = "correct-horse-battery-staple"
TEMPORARY = "Reset-temporary-from-the-centre"
CHOSEN = "the-one-only-its-owner-knows"
ADMIN_CSRF_COOKIE = "__Host-gp_admin_csrf"
CSRF_HEADER = "X-CSRF-Token"

TRADER_PHONE = "09120007001"
TRADER_PHONE_E164 = "+989120007001"
STRANGER_PHONE = "09120007999"

MANAGER = "business_admin1"
ACCOUNTANT = "accountant1"
TECHNICAL = "technical_admin1"


@pytest.fixture
def migrated(provisioned_database: RuntimeIdentities) -> RuntimeIdentities:
    result = run_alembic(
        provisioned_database.migrator_url,
        "upgrade",
        "head",
        app_role=provisioned_database.app_role,
        worker_role=provisioned_database.worker_role,
    )
    assert result.returncode == 0, f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}"
    return provisioned_database


@pytest.fixture
def client(migrated: RuntimeIdentities, tmp_path: Any) -> Iterator[Any]:
    from app.core.config import Settings
    from app.core.runtime import RuntimeServices
    from app.main import create_app
    from app.security.passwords import Argon2Parameters, hash_password
    from fastapi.testclient import TestClient

    settings = Settings(
        _env_file=None,
        app_env="test",
        database_url=migrated.app_url,
        redis_url="redis://127.0.0.1:6379/0",
        local_storage_root=tmp_path / "storage",
        release_commit="abcdef1234567",
        log_level="CRITICAL",
        auth_csrf_key_secret="c" * 40,
        auth_rate_limit_key_secret=None,
    )
    parameters = Argon2Parameters.from_settings(settings)
    encoded = hash_password(PASSWORD, parameters, max_length=settings.password_max_length)

    with psycopg.connect(_psycopg(migrated.owner_url)) as connection:
        for username, role in (
            (MANAGER, "business_admin"),
            (ACCOUNTANT, "accountant"),
            (TECHNICAL, "technical_admin"),
        ):
            row = connection.execute(
                "INSERT INTO admin_users (username, full_name, password_hash, status) "
                "VALUES (%s, %s, %s, 'active') RETURNING id",
                (username, username.title(), encoded),
            ).fetchone()
            assert row
            found = connection.execute("SELECT id FROM roles WHERE code = %s", (role,)).fetchone()
            assert found, f"migration 0008 should have seeded {role}"
            connection.execute(
                "INSERT INTO admin_user_roles (admin_user_id, role_id) VALUES (%s, %s)",
                (row[0], found[0]),
            )
        connection.commit()

    app = create_app(settings=settings)
    app.state.runtime = RuntimeServices.from_settings(settings)
    app.state.accepting_traffic = True
    with TestClient(app, base_url="https://admin.localhost") as test_client:
        registered = test_client.post(
            "/api/v1/traders/register",
            json={
                "display_name": "Goldsmith",
                "primary_phone": TRADER_PHONE,
                "contact_full_name": "Goldsmith Contact",
                "password": PASSWORD,
            },
        )
        assert registered.status_code == 200, registered.text
        yield test_client
    app.state.runtime.close()


def _psycopg(url: str) -> str:
    return url.replace("postgresql+psycopg://", "postgresql://", 1)


def sign_in_staff(client: Any, username: str = MANAGER) -> str:
    client.cookies.clear()
    response = client.post(
        "/api/v1/auth/admin/login", json={"identifier": username, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    token = client.cookies.get(ADMIN_CSRF_COOKIE)
    assert token
    return token


def trader_login(client: Any, password: str) -> int:
    client.cookies.clear()
    response = client.post(
        "/api/v1/auth/trader/login", json={"identifier": TRADER_PHONE, "password": password}
    )
    return int(response.status_code)


def ask_for_recovery(client: Any, phone: str) -> Any:
    client.cookies.clear()
    return client.post("/api/v1/auth/trader/recovery-requests", json={"phone_number": phone})


def _contact(url: str) -> tuple[Any, ...]:
    with psycopg.connect(_psycopg(url)) as connection:
        row = connection.execute(
            "SELECT id, status, recovery_requested_at, security_stamp_version "
            "FROM trader_users WHERE phone_number = %s",
            (TRADER_PHONE_E164,),
        ).fetchone()
    assert row
    return tuple(row)


def _sessions(url: str, trader_user_id: Any) -> list[tuple[Any, ...]]:
    with psycopg.connect(_psycopg(url)) as connection:
        return list(
            connection.execute(
                "SELECT revoked_at, revocation_reason FROM auth_sessions "
                "WHERE trader_user_id = %s",
                (trader_user_id,),
            ).fetchall()
        )


def _queue(client: Any) -> list[dict[str, Any]]:
    listed = client.get("/api/v1/trader-password-recovery")
    assert listed.status_code == 200, listed.text
    return list(listed.json()["requests"])


def test_the_whole_journey_from_request_to_a_password_only_the_trader_knows(
    client: Any, migrated: RuntimeIdentities
) -> None:
    # The trader is signed in somewhere — the floor for "every session ends".
    assert trader_login(client, PASSWORD) == 200
    contact_id = _contact(migrated.owner_url)[0]
    assert any(row[0] is None for row in _sessions(migrated.owner_url, contact_id))

    asked = ask_for_recovery(client, TRADER_PHONE)
    assert asked.status_code == 200, asked.text
    assert asked.json() == {"accepted": True}
    assert _contact(migrated.owner_url)[2] is not None

    # Asking does nothing to the credential: the old password still works.
    assert trader_login(client, PASSWORD) == 200

    token = sign_in_staff(client)
    queue = _queue(client)
    assert [row["phone_number"] for row in queue] == [TRADER_PHONE_E164]
    entry = queue[0]
    assert entry["trader_display_name"] == "Goldsmith"
    assert "password_hash" not in entry

    read = client.get(f"/api/v1/trader-password-recovery/{entry['trader_user_id']}")
    assert read.status_code == 200, read.text
    etag = read.headers["ETag"]

    reset = client.post(
        f"/api/v1/trader-password-recovery/{entry['trader_user_id']}/password-reset",
        json={"new_password": TEMPORARY, "reason": "called back the registered number"},
        headers={"If-Match": etag, CSRF_HEADER: token},
    )
    assert reset.status_code == 200, reset.text
    body = reset.json()
    assert body["status"] == "recovery_required"
    assert body["sessions_revoked"] >= 2
    assert TEMPORARY not in reset.text and TEMPORARY not in str(reset.headers)
    assert _queue(client) == []

    after = _sessions(migrated.owner_url, contact_id)
    assert all(row[0] is not None for row in after), "a session survived the reset"
    assert "trader_password_reset_by_center" in {row[1] for row in after}

    # Neither password signs in now: the old is replaced, the temporary is not access.
    assert trader_login(client, PASSWORD) == 401
    assert trader_login(client, TEMPORARY) == 401

    client.cookies.clear()
    recovered = client.post(
        "/api/v1/auth/trader/recover-password",
        json={
            "phone_number": TRADER_PHONE,
            "current_password": TEMPORARY,
            "new_password": CHOSEN,
        },
    )
    assert recovered.status_code == 200, recovered.text
    assert recovered.json() == {"recovered": True}
    # No session is handed out by recovery itself.
    assert not client.cookies

    assert _contact(migrated.owner_url)[1] == "active"
    assert trader_login(client, TEMPORARY) == 401
    assert trader_login(client, CHOSEN) == 200

    with psycopg.connect(_psycopg(migrated.owner_url)) as connection:
        actions = {
            row[0]
            for row in connection.execute(
                "SELECT action FROM audit_logs WHERE entity_id = %s", (contact_id,)
            ).fetchall()
        }
    assert {"credential.trader_reset_by_center", "credential.trader_recovered"} <= actions


def test_a_request_answers_the_same_for_a_customer_a_stranger_and_nonsense(
    client: Any, migrated: RuntimeIdentities
) -> None:
    answers = [
        ask_for_recovery(client, phone) for phone in (TRADER_PHONE, STRANGER_PHONE, "not-a-phone")
    ]
    assert {response.status_code for response in answers} == {200}
    assert len({response.text for response in answers}) == 1

    token = sign_in_staff(client)
    del token
    assert [row["phone_number"] for row in _queue(client)] == [TRADER_PHONE_E164]


def test_asking_twice_keeps_the_first_time(client: Any, migrated: RuntimeIdentities) -> None:
    ask_for_recovery(client, TRADER_PHONE)
    first = _contact(migrated.owner_url)[2]
    ask_for_recovery(client, TRADER_PHONE)
    assert _contact(migrated.owner_url)[2] == first


def test_recovery_is_refused_for_an_account_nobody_reset(
    client: Any, migrated: RuntimeIdentities
) -> None:
    """Otherwise anybody holding a working password could drive their own account into a
    state only the centre can create — and the refusal looks like any other failure."""

    refused = client.post(
        "/api/v1/auth/trader/recover-password",
        json={
            "phone_number": TRADER_PHONE,
            "current_password": PASSWORD,
            "new_password": CHOSEN,
        },
    )
    assert refused.status_code == 401, refused.text
    assert _contact(migrated.owner_url)[1] == "active"
    assert trader_login(client, PASSWORD) == 200


def test_a_dismissal_needs_a_reason_and_leaves_the_account_alone(
    client: Any, migrated: RuntimeIdentities
) -> None:
    ask_for_recovery(client, TRADER_PHONE)
    token = sign_in_staff(client)
    entry = _queue(client)[0]
    headers = {"If-Match": f'"rv-{entry["record_version"]}"', CSRF_HEADER: token}
    path = f"/api/v1/trader-password-recovery/{entry['trader_user_id']}/dismiss"

    blank = client.post(path, json={"reason": "   "}, headers=headers)
    assert blank.status_code == 400, blank.text

    dismissed = client.post(path, json={"reason": "nobody answered"}, headers=headers)
    assert dismissed.status_code == 200, dismissed.text
    assert dismissed.json()["status"] == "active"
    assert _queue(client) == []
    assert trader_login(client, PASSWORD) == 200


def test_a_stale_version_is_refused(client: Any, migrated: RuntimeIdentities) -> None:
    """Two staff members working the queue must not both reset the same contact."""

    ask_for_recovery(client, TRADER_PHONE)
    token = sign_in_staff(client)
    entry = _queue(client)[0]
    stale = {"If-Match": f'"rv-{entry["record_version"] - 1}"', CSRF_HEADER: token}
    refused = client.post(
        f"/api/v1/trader-password-recovery/{entry['trader_user_id']}/password-reset",
        json={"new_password": TEMPORARY, "reason": "called back"},
        headers=stale,
    )
    assert refused.status_code == 412, refused.text
    assert _contact(migrated.owner_url)[1] == "active"


def test_a_suspended_contact_is_not_reset(client: Any, migrated: RuntimeIdentities) -> None:
    """The recovery would end at `active`, quietly lifting a suspension."""

    with psycopg.connect(_psycopg(migrated.owner_url)) as connection:
        connection.execute(
            "UPDATE trader_users SET status = 'suspended' WHERE phone_number = %s",
            (TRADER_PHONE_E164,),
        )
        connection.commit()
    contact_id = _contact(migrated.owner_url)[0]

    # Nor is it queued.
    ask_for_recovery(client, TRADER_PHONE)
    assert _contact(migrated.owner_url)[2] is None

    token = sign_in_staff(client)
    with psycopg.connect(_psycopg(migrated.owner_url)) as connection:
        version = connection.execute(
            "SELECT record_version FROM trader_users WHERE id = %s", (contact_id,)
        ).fetchone()
    assert version
    refused = client.post(
        f"/api/v1/trader-password-recovery/{contact_id}/password-reset",
        json={"new_password": TEMPORARY, "reason": "called back"},
        headers={"If-Match": f'"rv-{version[0]}"', CSRF_HEADER: token},
    )
    assert refused.status_code == 400, refused.text
    assert _contact(migrated.owner_url)[1] == "suspended"


def _assert_the_permission_refused_it(client: Any, refused: Any, token: str) -> None:
    """A 403 from the CSRF check looks identical; `logout` with the same token proves the
    token was good, leaving the missing grant as the only cause (see
    `test_trader_registration.assert_the_permission_is_what_refused_it`)."""

    assert refused.status_code == 403, refused.text
    probe = client.post("/api/v1/auth/logout", headers={CSRF_HEADER: token})
    assert probe.status_code == 200, probe.text


def test_reading_the_queue_without_the_permission_is_refused(client: Any) -> None:
    ask_for_recovery(client, TRADER_PHONE)
    token = sign_in_staff(client, TECHNICAL)
    refused = client.get("/api/v1/trader-password-recovery")
    _assert_the_permission_refused_it(client, refused, token)


def test_reading_one_request_without_the_permission_is_refused(
    client: Any, migrated: RuntimeIdentities
) -> None:
    ask_for_recovery(client, TRADER_PHONE)
    contact_id = _contact(migrated.owner_url)[0]
    token = sign_in_staff(client, TECHNICAL)
    refused = client.get(f"/api/v1/trader-password-recovery/{contact_id}")
    _assert_the_permission_refused_it(client, refused, token)


def test_resetting_a_trader_without_the_permission_is_refused(
    client: Any, migrated: RuntimeIdentities
) -> None:
    ask_for_recovery(client, TRADER_PHONE)
    # The accountant *can* read the queue — the floor — and still may not act on it.
    token = sign_in_staff(client, ACCOUNTANT)
    entry = _queue(client)[0]
    refused = client.post(
        f"/api/v1/trader-password-recovery/{entry['trader_user_id']}/password-reset",
        json={"new_password": TEMPORARY, "reason": "called back"},
        headers={"If-Match": f'"rv-{entry["record_version"]}"', CSRF_HEADER: token},
    )
    _assert_the_permission_refused_it(client, refused, token)
    assert _contact(migrated.owner_url)[1] == "active"


def test_dismissing_a_request_without_the_permission_is_refused(
    client: Any, migrated: RuntimeIdentities
) -> None:
    ask_for_recovery(client, TRADER_PHONE)
    token = sign_in_staff(client, ACCOUNTANT)
    entry = _queue(client)[0]
    refused = client.post(
        f"/api/v1/trader-password-recovery/{entry['trader_user_id']}/dismiss",
        json={"reason": "nobody answered"},
        headers={"If-Match": f'"rv-{entry["record_version"]}"', CSRF_HEADER: token},
    )
    _assert_the_permission_refused_it(client, refused, token)
    assert _contact(migrated.owner_url)[2] is not None
