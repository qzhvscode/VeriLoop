"""T16.4 迁移：在 SQLite 或已授权的空 veriloop_test_ MySQL 库上从 t1603 升级，旧运行补 adapter。"""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlalchemy.engine import make_url

from veriloop_api.db.session import make_engine, migrate
from veriloop_api.main import create_app


def test_script_migration_backfills_executor(tmp_path):
    override = os.environ.get("VERILOOP_T1604_TEST_DB_URL")
    if override:
        url_info = make_url(override)
        if url_info.get_backend_name() != "mysql" or not (url_info.database or "").startswith(
            "veriloop_test_"
        ):
            pytest.fail("迁移补测只接收已授权的 veriloop_test_ MySQL 测试库")
    url = override or f"sqlite:///{tmp_path / 'previous.db'}"
    engine = make_engine(url)
    config = Config()
    config.set_main_option(
        "script_location", str(Path(__file__).parents[1] / "src/veriloop_api/db/migrations")
    )
    with engine.begin() as connection:
        assert not inspect(connection).get_table_names(), "迁移测试需要独立空库"
        config.attributes["connection"] = connection
        command.upgrade(config, "t1603_definition_changes")
        connection.execute(text("INSERT INTO constraint_model (id, document) VALUES ('m', '{}')"))
        connection.execute(
            text(
                "INSERT INTO baseline (id, model_id, created_at, approved_by, content_hash, "
                "snapshot) VALUES ('M-B1', 'm', '2026', 'x', :hash, '{}')"
            ),
            {"hash": "0" * 64},
        )
        connection.execute(
            text(
                "INSERT INTO test_run (id, baseline_id, mode, target, started_at, status, "
                "selected_case_ids) VALUES ('old', 'M-B1', 'deterministic', 't', '2026', "
                "'finished', '[]')"
            )
        )
    migrate(engine)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT executor FROM test_run WHERE id = 'old'")) == (
            "adapter"
        )
        assert connection.scalar(text("SELECT version_num FROM alembic_version")) == (
            "t1701_custom_methods"
        )
        tables = set(inspect(connection).get_table_names())
        assert {"script", "script_compilation"} <= tables
        columns = {c["name"] for c in inspect(connection).get_columns("execution")}
        assert {"script_id", "script_version"} <= columns
    engine.dispose()
    with TestClient(create_app(url)) as client:
        run = client.get("/api/runs/old").json()
        assert run["executor"] == "adapter"
