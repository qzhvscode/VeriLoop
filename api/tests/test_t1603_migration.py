"""Exercise the audit table upgrade on SQLite or an authorized empty MySQL test database."""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlalchemy.engine import make_url

from veriloop.model.codec import load_yaml
from veriloop_api.db.session import make_engine, migrate
from veriloop_api.main import create_app


def test_definition_change_migration(tmp_path, submit):
    override = os.environ.get("VERILOOP_T1603_TEST_DB_URL")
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
        command.upgrade(config, "t1402_change_requests")
        connection.execute(
            text("INSERT INTO constraint_model (id, document) VALUES (:id, :doc)"),
            {"id": "existing", "doc": "{}"},
        )
    migrate(engine)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT id FROM constraint_model")) == "existing"
        assert connection.scalar(text("SELECT version_num FROM alembic_version")) == (
            "t1603_definition_changes"
        )
    engine.dispose()
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    with TestClient(create_app(url)) as client:
        assert client.get("/api/models/existing/definition-changes").json() == []
        imported = submit(client, model)
        assert imported.status_code == 201, imported.text
        root = f"/api/models/{imported.json()['id']}"
        created = client.post(
            f"{root}/outcomes",
            json={"changed_by": "迁移测试", "content": {"id": "out.migration", "kind": "accept"}},
        )
        assert created.status_code == 201, created.text
        assert client.get(f"{root}/definition-changes").json() == [created.json()["change"]]
