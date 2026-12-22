from __future__ import annotations

import re
from copy import deepcopy
from pathlib import Path

import yaml
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from veriloop.model.codec import load_yaml
from veriloop_api.db.models import ReviewRecordRow
from veriloop_api.main import create_app
from veriloop_api.model_changes import GROUPS


def test_import_validate_review_baseline_and_diff(tmp_path, submit, approve_all, register_change):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    with TestClient(app) as client:
        tables = set(inspect(app.state.engine).get_table_names())
        assert {
            "alembic_version",
            "constraint_model",
            "requirement",
            "constraint_item",
            "review_record",
            "baseline",
            "change_request",
            "trace_link",
        } <= tables
        r = submit(client, model)
        assert r.status_code == 201, r.text
        model_id = r.json()["id"]
        assert "version" not in r.json()["model"]
        assert client.get(f"/api/models/{model_id}").status_code == 200
        assert len(
            client.get(f"/api/models/{model_id}/items", params={"category": "domains"}).json()
        ) == len(model["domains"])
        assert client.post(f"/api/models/{model_id}/validate").json() == {
            "valid": True,
            "errors": [],
        }
        r = client.post(
            f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "负责人"}
        )
        assert r.status_code == 409 and any(x["rule"] == "V10" for x in r.json()["errors"])
        approve_all(client, model_id, model)
        r = client.post(
            f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "负责人"}
        )
        assert r.status_code == 201, r.text
        first = r.json()
        assert first["id"] == "TL-B1" and len(first["content_hash"]) == 64
        other_model_id = submit(client, model).json()["id"]
        cross_model = client.post(
            f"/api/models/{other_model_id}/baselines",
            json={
                "id": "OTHER-B1",
                "parent": "TL-B1",
                "change_request": "CR-001",
                "approved_by": "负责人",
            },
        )
        assert cross_model.status_code == 409
        missing_parent = client.post(
            f"/api/models/{other_model_id}/baselines",
            json={
                "id": "OTHER-B1",
                "parent": "TL-B9",
                "change_request": "CR-001",
                "approved_by": "负责人",
            },
        )
        assert missing_parent.status_code == 404
        assert (
            client.post(
                f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "负责人"}
            ).status_code
            == 409
        )
        for method in ("put", "patch"):
            assert (
                getattr(client, method)("/api/baselines/TL-B1", json={"snapshot": {}}).status_code
                == 409
            )
        assert client.delete("/api/baselines/TL-B1").status_code == 409
        for data in (
            {"id": "TL-B2", "approved_by": "负责人"},
            {"id": "TL-B2", "approved_by": "负责人", "parent": "TL-B1"},
            {"id": "TL-B2", "approved_by": "负责人", "change_request": "CR-001"},
            {"id": "TL-B2", "approved_by": "负责人", "parent": "TL-B1", "change_request": " "},
        ):
            assert client.post(f"/api/models/{model_id}/baselines", json=data).status_code == 422
        assert register_change(client, model_id).json()["id"] == "CR-001"
        original = deepcopy(client.get("/api/baselines/TL-B1").json())
        item = model["variables"][0]
        assert (
            client.post(
                f"/api/models/{model_id}/items/{item['id']}/reviews",
                json={"decision": "needs_change", "reviewer": "负责人", "comment": "复核"},
            ).status_code
            == 201
        )
        assert client.get("/api/baselines/TL-B1").json() == original
        assert (
            client.post(
                f"/api/models/{model_id}/baselines",
                json={
                    "id": "TL-B2",
                    "parent": "TL-B1",
                    "change_request": "CR-001",
                    "approved_by": "负责人",
                },
            ).status_code
            == 409
        )
        assert (
            client.post(
                f"/api/models/{model_id}/items/{item['id']}/reviews",
                json={"decision": "approved", "reviewer": "负责人", "comment": "通过"},
            ).status_code
            == 201
        )
        r = client.post(
            f"/api/models/{model_id}/baselines",
            json={
                "id": "TL-B2",
                "parent": "TL-B1",
                "change_request": "CR-001",
                "approved_by": "负责人",
            },
        )
        assert r.status_code == 201 and r.json()["content_hash"] != first["content_hash"]
        difference = client.get("/api/baselines/TL-B1/diff/TL-B2").json()
        assert (
            item["id"] in difference["review_changed"]
            and difference["modified"] == []
            and difference["added"] == []
            and difference["removed"] == []
        )
        with Session(app.state.engine) as session:
            assert (
                len(session.scalars(select(ReviewRecordRow)).all())
                == sum(len(model[g]) for g in GROUPS) + 2
            )


def test_import_rejects_forged_approval_and_invalid_yaml(tmp_path, submit):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    with TestClient(app) as client:
        model["variables"][0]["review"]["status"] = "approved"
        assert submit(client, model).status_code == 422
        assert (
            client.post(
                "/api/models", content=b": invalid: [", headers={"Content-Type": "application/yaml"}
            ).status_code
            == 422
        )
        assert client.get("/api/models/missing").status_code == 404


def test_multipart_yaml_upload_and_review_llm_gate(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    model = load_yaml(Path("core/tests/golden/trainlab/model.yaml").read_text(encoding="utf-8"))
    item = model["variables"][0]
    item["origin"] = {
        "kind": "llm",
        "model": "example",
        "prompt_version": "v1",
        "generated_at": "2026-11-09T00:00:00Z",
    }
    with TestClient(app) as client:
        payload = yaml.safe_dump(model, allow_unicode=True).encode("utf-8")
        response = client.post(
            "/api/models", files={"file": ("model.yaml", payload, "application/yaml")}
        )
        assert response.status_code == 201, response.text
        model_id = response.json()["id"]
        response = client.post(
            f"/api/models/{model_id}/baselines", json={"id": "TL-B1", "approved_by": "负责人"}
        )
        assert response.status_code == 409 and any(
            x["rule"] == "V10" for x in response.json()["errors"]
        )


def test_upload_duplicate_yaml_keys_rejected(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'api.db'}")
    with TestClient(app) as client:
        response = client.post(
            "/api/models",
            content=b"requirements: []\nrequirements: []\n",
            headers={"Content-Type": "application/yaml"},
        )
        assert response.status_code == 422


def test_static_openapi_references_and_response_contract():
    doc = yaml.safe_load(Path("docs/api/openapi.yaml").read_text(encoding="utf-8"))

    def walk(value):
        if isinstance(value, dict):
            if "$ref" in value:
                ref = value["$ref"]
                assert ref.startswith("#/")
                target = doc
                for token in ref[2:].split("/"):
                    target = target[token.replace("~1", "/").replace("~0", "~")]
                assert target is not None
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(doc)
    assert "multipart/form-data" in doc["paths"]["/api/models"]["post"]["requestBody"]["content"]
    assert doc["paths"]["/api/baselines/{id}"]["patch"]["responses"]["409"]


def test_static_openapi_lists_exactly_the_implemented_operations():
    """契约与实现的路径、方法必须一致；路径参数名不同不算差异。"""
    methods = {"get", "post", "put", "patch", "delete"}

    def operations(doc):
        return {
            (method, re.sub(r"\{[^}]+\}", "{}", path))
            for path, item in doc["paths"].items()
            for method in item
            if method in methods
        }

    contract = yaml.safe_load(Path("docs/api/openapi.yaml").read_text(encoding="utf-8"))
    assert operations(contract) == operations(create_app("sqlite:///:memory:").openapi())


def test_missing_database_configuration_fails_at_startup(monkeypatch):
    import pytest

    monkeypatch.delenv("VERILOOP_DB_URL", raising=False)
    with pytest.raises(RuntimeError, match="VERILOOP_DB_URL"), TestClient(create_app()):
        pass
