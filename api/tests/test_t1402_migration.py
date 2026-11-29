"""Exercise the T14.4 migration against a populated old schema."""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from veriloop_api.db.session import make_engine, migrate
from veriloop_api.main import create_app


def test_upgrade_preserves_legacy_change_references_and_baselines(tmp_path, register_change):
    url = os.environ.get("VERILOOP_T1402_TEST_DB_URL", f"sqlite:///{tmp_path / 'old.db'}")
    engine = make_engine(url)
    config = Config()
    config.set_main_option(
        "script_location", str(Path(__file__).parents[1] / "src/veriloop_api/db/migrations")
    )
    with engine.begin() as connection:
        assert not inspect(connection).get_table_names(), "迁移测试需要独立空库"
        config.attributes["connection"] = connection
        command.upgrade(config, "t1401_defects_trace")
        for statement in (
            "INSERT INTO constraint_model (id, document) VALUES "
            """('model', '{"requirements":[{"id":"REQ-ORD-01","text":"original"}]}')""",
            "INSERT INTO requirement (model_id, item_id, text) "
            "VALUES ('model', 'REQ-ORD-01', 'original'), ('model', 'REQ-ORD-02', 'unrefined')",
            "INSERT INTO constraint_item (model_id, item_id, category, content) "
            """VALUES ('model', 'var.demo', 'variables', '{"refines":["REQ-ORD-01"]}')""",
            "INSERT INTO baseline (id, model_id, parent, created_at, approved_by, content_hash,"
            " snapshot, change_request) VALUES "
            "('TL-B1','model',NULL,'2026-01','owner','hash1','{}',NULL),"
            """ ('TL-B2','model','TL-B1','2026-02','owner','hash2','{"original":true}','CR-007')""",
            "INSERT INTO trace_link (source, target, kind, baseline_id)"
            " VALUES ('source', 'target', 'derives', 'TL-B2')",
        ):
            connection.exec_driver_sql(statement)
    migrate(engine)
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text("UPDATE baseline SET change_request='missing' WHERE id='TL-B2'"))
    with engine.connect() as connection:
        assert connection.execute(
            text("SELECT source, target, baseline_id FROM trace_link")
        ).all() == [("source", "target", "TL-B2")]
    engine.dispose()

    with TestClient(create_app(url)) as client:
        baseline = client.get("/api/baselines/TL-B2").json()
        assert baseline["snapshot"] == {"original": True}
        assert baseline["parent"] == "TL-B1"
        assert baseline["content_hash"] == "hash2"
        assert baseline["change_request"] == "CR-007"
        assert [row["status"] for row in client.get("/api/models/model/requirements").json()] == [
            "已精化",
            "未精化",
        ]
        assert client.get("/api/models/model/change-requests").json() == [
            {
                "id": "CR-007",
                "legacy": True,
                "problem": None,
                "change": None,
                "affected": [],
                "created_at": None,
                "from_baseline": "TL-B1",
                "to_baseline": "TL-B2",
            }
        ]
        assert (
            client.post(
                "/api/models/model/baselines",
                json={
                    "id": "TL-B3",
                    "approved_by": "owner",
                    "parent": "TL-B2",
                    "change_request": "CR-007",
                },
            ).status_code
            == 422
        )
        assert register_change(client, "model").json()["id"] == "CR-008"
