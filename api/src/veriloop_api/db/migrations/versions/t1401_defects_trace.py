"""Add defect storage, trace indexes and the parent baseline foreign key."""

import sqlalchemy as sa
from alembic import op

revision = "t1401_defects_trace"
down_revision = "t1302_test_runs"
branch_labels = None
depends_on = None


def _change_parent_constraint(*, create: bool) -> None:
    connection = op.get_bind()
    sqlite = connection.dialect.name == "sqlite"
    if sqlite:
        # Batch mode temporarily removes the referenced table while it is rebuilt.
        if not connection.connection.driver_connection.in_transaction:
            connection.exec_driver_sql("BEGIN")
        connection.exec_driver_sql("PRAGMA defer_foreign_keys=ON")
    with op.batch_alter_table("baseline") as batch:
        if create:
            batch.create_foreign_key("fk_baseline_parent", "baseline", ["parent"], ["id"])
        else:
            batch.drop_constraint("fk_baseline_parent", type_="foreignkey")
    if sqlite:
        violations = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise ValueError(f"迁移后存在无效外键：{violations}")
        # Clear SQLite's deferred counters from the temporary DROP after checking integrity.
        connection.exec_driver_sql("PRAGMA defer_foreign_keys=OFF")


def upgrade() -> None:
    _change_parent_constraint(create=True)
    op.create_index("ix_trace_link_source", "trace_link", ["source"])
    op.create_index("ix_trace_link_target", "trace_link", ["target"])
    op.create_table(
        "defect",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column(
            "execution_id",
            sa.String(64),
            sa.ForeignKey("execution.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("created_at", sa.String(64), nullable=False),
        sa.Column("confirmed_at", sa.String(64), nullable=True),
        sa.Column("closed_at", sa.String(64), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
    )
    op.create_index("ix_defect_execution_id", "defect", ["execution_id"])
    op.execute(
        sa.text("""
        INSERT INTO trace_link (source, target, kind, baseline_id)
        SELECT test_case.case_id, execution.id, 'verifies', test_run.baseline_id
        FROM execution
        JOIN test_run ON test_run.id = execution.run_id
        JOIN test_case ON test_case.pk = execution.case_pk
                       AND test_case.baseline_id = test_run.baseline_id
        WHERE NOT EXISTS (
            SELECT 1 FROM trace_link
            WHERE trace_link.baseline_id = test_run.baseline_id
              AND trace_link.source = test_case.case_id
              AND trace_link.target = execution.id
              AND trace_link.kind = 'verifies'
        )
    """)
    )


def downgrade() -> None:
    op.drop_table("defect")
    op.execute(sa.text("DELETE FROM trace_link WHERE kind IN ('verifies', 'detects')"))
    op.drop_index("ix_trace_link_target", table_name="trace_link")
    op.drop_index("ix_trace_link_source", table_name="trace_link")
    _change_parent_constraint(create=False)
