"""Upgrade an existing database without losing its model records."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from veriloop_api.db.session import make_engine, migrate


def test_upgrade_existing_sqlite_database(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'old.db'}")
    config = Config()
    config.set_main_option(
        "script_location", str(Path(__file__).parents[1] / "src/veriloop_api/db/migrations")
    )
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "t1205_derivation_time")
        connection.execute(
            text("INSERT INTO constraint_model (id, document) VALUES (:id, :doc)"),
            {"id": "old-model", "doc": "{}"},
        )
    migrate(engine)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT id FROM constraint_model")) == "old-model"
        assert connection.scalar(text("PRAGMA foreign_keys")) == 1
        assert (
            connection.scalar(text("SELECT version_num FROM alembic_version"))
            == "t1603_definition_changes"
        )
    schema = inspect(engine)
    assert {"test_run", "execution"}.issubset(schema.get_table_names())
    assert "selected_case_ids" in {column["name"] for column in schema.get_columns("test_run")}
    refs = schema.get_foreign_keys("execution")
    assert any(
        ref["referred_table"] == "test_case" and ref["options"]["ondelete"] == "RESTRICT"
        for ref in refs
    )
    unique = schema.get_unique_constraints("execution")
    assert any(item["column_names"] == ["run_id", "case_pk"] for item in unique)
