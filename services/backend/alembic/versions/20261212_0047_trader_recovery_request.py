"""A trader contact can ask the centre to reset a forgotten password.

One nullable column on `trader_users`, and nothing else.

**Why a column and not a queue table.** The centre's recovery queue holds at most one open
item per contact: asking twice is the same request, not two. A table would need a status
CHECK, a catalogue entry, its own grants and a partial unique index to say exactly what one
nullable timestamp already says. The history is not lost by this choice — every request is an
`auth_events` row, and every reset or dismissal is an `audit_logs` row naming the staff member
and their reason.

**No grant.** `trader_users` has carried a table-level `GRANT UPDATE` to the runtime roles since
`20260801_0007`, so the new column is writable by the same identities that already write the
password hash and the status next to it.

Revision ID: 20261212_0047
Revises: 20261002_0046
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261212_0047"
down_revision: str | Sequence[str] | None = "20261002_0046"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "trader_users",
        sa.Column("recovery_requested_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("trader_users", "recovery_requested_at")
