"""Verify migration of a populated database and its old execution edges."""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from veriloop_api.db.session import make_engine, migrate


def test_upgrade_preserves_existing_baselines_and_execution(tmp_path):
    url = os.environ.get("VERILOOP_T1401_TEST_DB_URL", f"sqlite:///{tmp_path / 'old.db'}")
    engine = make_engine(url)
    config = Config()
    config.set_main_option(
        "script_location", str(Path(__file__).parents[1] / "src/veriloop_api/db/migrations")
    )
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "t1302_test_runs")
        for statement in (
            "INSERT INTO constraint_model (id, document) VALUES ('model', '{}')",
            "INSERT INTO baseline (id, model_id, parent, created_at, approved_by, content_hash,"
            " snapshot) VALUES ('TL-B1','model',NULL,'2026','owner','hash','{}'),"
            " ('TL-B2','model','TL-B1','2026','owner','hash','{}')",
            "INSERT INTO test_case (pk, baseline_id, case_id, position, content)"
            " VALUES (1, 'TL-B2', 'TC1', 0, '{}')",
            "INSERT INTO test_run (id, baseline_id, mode, target, started_at, status,"
            " selected_case_ids) VALUES ('R1', 'TL-B2', 'deterministic', 'test', '2026',"
            " 'finished', '[\"TC1\"]')",
            "INSERT INTO execution (id, run_id, case_pk, started_at, verdict)"
            " VALUES ('E1', 'R1', 1, '2026', 'PASS')",
        ):
            connection.execute(text(statement))
    migrate(engine)
    schema = inspect(engine)
    assert "defect" in schema.get_table_names()
    assert {item["name"] for item in schema.get_indexes("trace_link")} >= {
        "ix_trace_link_source",
        "ix_trace_link_target",
    }
    assert any(
        item["constrained_columns"] == ["parent"] and item["referred_table"] == "baseline"
        for item in schema.get_foreign_keys("baseline")
    )
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT parent FROM baseline WHERE id='TL-B2'")) == "TL-B1"
        assert connection.scalar(text("SELECT verdict FROM execution WHERE id='E1'")) == "PASS"
        assert connection.execute(
            text("SELECT source, target, baseline_id FROM trace_link WHERE kind='verifies'")
        ).all() == [("TC1", "E1", "TL-B2")]
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("UPDATE baseline SET parent='missing' WHERE id='TL-B2'"))
    engine.dispose()
