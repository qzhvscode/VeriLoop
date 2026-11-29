import pytest
import yaml


@pytest.fixture
def submit():
    def import_model(client, model):
        return client.post(
            "/api/models",
            content=yaml.safe_dump(model, allow_unicode=True, sort_keys=False).encode("utf-8"),
            headers={"Content-Type": "application/yaml"},
        )

    return import_model


@pytest.fixture
def approve_all():
    def approve(client, model_id, model):
        for group in ("variables", "domains", "decision_tables", "state_machines"):
            for item in model[group]:
                response = client.post(
                    f"/api/models/{model_id}/items/{item['id']}/reviews",
                    json={"decision": "approved", "reviewer": "负责人", "comment": "核对通过"},
                )
                assert response.status_code == 201, response.text

    return approve


@pytest.fixture
def register_change():
    def register(client, model_id, affected=("REQ-ORD-01",), **kwargs):
        return client.post(
            f"/api/models/{model_id}/change-requests",
            json={
                "problem": "测试问题",
                "change": "更新工作版本",
                "affected": list(affected),
                **kwargs,
            },
        )

    return register
