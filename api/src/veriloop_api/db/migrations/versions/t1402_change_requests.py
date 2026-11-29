"""Persist current requirement status and enforce baseline change-request references."""

from collections import defaultdict

import sqlalchemy as sa
from alembic import op

revision = "t1402_change_requests"
down_revision = "t1401_defects_trace"
branch_labels = None
depends_on = None


def _baseline_fk(*, create: bool) -> None:
    connection = op.get_bind()
    sqlite = connection.dialect.name == "sqlite"
    if sqlite:
        if not connection.connection.driver_connection.in_transaction:
            connection.exec_driver_sql("BEGIN")
        connection.exec_driver_sql("PRAGMA defer_foreign_keys=ON")
    with op.batch_alter_table("baseline") as batch:
        if create:
            batch.create_foreign_key(
                "fk_baseline_change_request", "change_request", ["change_request"], ["id"]
            )
        else:
            batch.drop_constraint("fk_baseline_change_request", type_="foreignkey")
    if sqlite:
        violations = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise ValueError(f"迁移后存在无效外键：{violations}")
        connection.exec_driver_sql("PRAGMA defer_foreign_keys=OFF")


def upgrade() -> None:
    op.add_column(
        "requirement", sa.Column("status", sa.String(32), nullable=False, server_default="未精化")
    )
    op.add_column("requirement", sa.Column("clarification_question", sa.Text(), nullable=True))
    with op.batch_alter_table("change_request") as batch:
        batch.add_column(sa.Column("model_id", sa.String(64), nullable=True))
        batch.create_foreign_key(
            "fk_change_request_model", "constraint_model", ["model_id"], ["id"]
        )
    connection = op.get_bind()
    requirement = sa.table(
        "requirement", sa.column("model_id"), sa.column("item_id"), sa.column("status")
    )
    items = sa.table("constraint_item", sa.column("model_id"), sa.column("content", sa.JSON()))
    refined = defaultdict(set)
    for model_id, content in connection.execute(sa.select(items.c.model_id, items.c.content)):
        refined[model_id].update(content.get("refines", []))
    for model_id, ids in refined.items():
        if ids:
            connection.execute(
                requirement.update()
                .where(requirement.c.model_id == model_id, requirement.c.item_id.in_(sorted(ids)))
                .values(status="已精化")
            )

    baseline = sa.table("baseline", sa.column("change_request"))
    requests = sa.table(
        "change_request", sa.column("id", sa.String()), sa.column("content", sa.JSON())
    )
    missing = connection.scalars(
        sa.select(baseline.c.change_request)
        .where(
            baseline.c.change_request.is_not(None),
            ~sa.exists(sa.select(requests.c.id).where(requests.c.id == baseline.c.change_request)),
        )
        .distinct()
    ).all()
    if missing:
        connection.execute(
            requests.insert(),
            [{"id": code, "content": {"legacy": True}} for code in missing],
        )
    _baseline_fk(create=True)


def downgrade() -> None:
    _baseline_fk(create=False)
    requests = sa.table(
        "change_request", sa.column("id"), sa.column("model_id"), sa.column("content", sa.JSON())
    )
    connection = op.get_bind()
    placeholders = [
        code
        for code, content in connection.execute(
            sa.select(requests.c.id, requests.c.content).where(requests.c.model_id.is_(None))
        )
        if content == {"legacy": True}
    ]
    if placeholders:
        connection.execute(requests.delete().where(requests.c.id.in_(placeholders)))
    with op.batch_alter_table("change_request") as batch:
        batch.drop_constraint("fk_change_request_model", type_="foreignkey")
        batch.drop_column("model_id")
    op.drop_column("requirement", "clarification_question")
    op.drop_column("requirement", "status")
