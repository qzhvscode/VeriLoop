"""Edit working model outcomes and observations with an append-only audit trail."""

import json
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from veriloop.model.codec import canonical_json
from veriloop.model.schema import Review, StrictModel
from veriloop.model.validation import validate_model
from veriloop_api.db.models import ConstraintItemRow, DefinitionChangeRow
from veriloop_api.model_changes import NonBlank, _begin_write, _replace_item

type DefinitionGroup = Literal["outcomes", "observations"]


class DefinitionWrite(StrictModel):
    changed_by: NonBlank
    content: dict


def _invalid(errors: list[dict[str, str]]) -> JSONResponse:
    return JSONResponse(status_code=422, content={"errors": errors})


async def _read_definition(request: Request) -> DefinitionWrite | JSONResponse:
    try:
        data = await request.json()
    except (UnicodeDecodeError, ValueError):
        return _invalid([{"rule": "schema", "path": "body", "message": "请求体必须是 JSON 对象"}])
    try:
        return DefinitionWrite.model_validate(data)
    except ValidationError as exc:
        return _invalid(
            [
                {
                    "rule": "schema",
                    "path": ".".join(("body", *map(str, error["loc"]))),
                    "message": error["msg"],
                }
                for error in exc.errors(include_url=False)
            ]
        )


DefinitionBody = Annotated[DefinitionWrite | JSONResponse, Depends(_read_definition)]


def _affected_items(document: dict, group: DefinitionGroup, target_id: str) -> set[str]:
    outcome_ids = (
        {target_id}
        if group == "outcomes"
        else {
            outcome["id"]
            for outcome in document["outcomes"]
            if any(assertion["target"] == target_id for assertion in outcome["assertions"])
        }
    )
    if not outcome_ids:
        return set()
    domains = {
        domain["id"]
        for domain in document["domains"]
        if {domain["on_valid"], domain["on_invalid"], *(p["outcome"] for p in domain["partitions"])}
        & outcome_ids
    }
    tables = {
        table["id"]
        for table in document["decision_tables"]
        if any(action["outcome"] in outcome_ids for action in table["actions"])
    }
    machines = {
        machine["id"]
        for machine in document["state_machines"]
        if machine["illegal_event_outcome"] in outcome_ids
        or any(
            entry["outcome"] in outcome_ids
            for entry in (*machine["transitions"], *machine["illegal_events"])
        )
    }
    return domains | tables | machines


def _change_view(row: DefinitionChangeRow) -> dict:
    return {
        "id": str(row.id),
        "target_id": row.target_id,
        "kind": row.kind,
        "changed_by": row.changed_by,
        "changed_at": row.changed_at,
        "operation": row.operation,
        "before": row.before,
        "after": row.after,
    }


def install_definition_change_routes(app, engine, get_model) -> None:
    """Register working-definition writes and history reads."""

    def write_definition(
        model_id: str, group: DefinitionGroup, body: DefinitionBody, target_id: str | None = None
    ):
        if isinstance(body, JSONResponse):
            return body
        with Session(engine) as session, session.begin():
            _begin_write(session)
            model = get_model(session, model_id, lock=True)
            entries = model.document[group]
            new_id = body.content.get("id")
            creating = target_id is None
            existing = next(
                (entry for entry in entries if entry["id"] == (new_id if creating else target_id)),
                None,
            )
            if creating:
                if existing is not None:
                    raise HTTPException(409, detail="同 ID 的模型定义已存在")
                revised = {**model.document, group: [*entries, body.content]}
            else:
                if existing is None:
                    raise HTTPException(404, detail="模型定义不存在")
                if new_id != target_id:
                    return _invalid(
                        [
                            {
                                "rule": "V1",
                                "path": f"{group}.{target_id}.id",
                                "message": "请求中的定义 ID 必须与路径一致",
                            }
                        ]
                    )
                revised = _replace_item(model.document, group, target_id, body.content)
            if errors := validate_model(revised):
                return _invalid(errors)
            document = json.loads(canonical_json(revised))
            saved = next(entry for entry in document[group] if entry["id"] == new_id)
            if saved == existing:
                return {"content": saved, "affected_item_ids": [], "change": None}

            affected = set() if creating else _affected_items(document, group, saved["id"])
            if affected:
                rows = session.scalars(
                    select(ConstraintItemRow).where(
                        ConstraintItemRow.model_id == model_id,
                        ConstraintItemRow.item_id.in_(affected),
                    )
                )
                draft = Review(status="draft").model_dump(mode="json")
                for row in rows:
                    document[row.category] = [
                        {**item, "review": draft} if item["id"] == row.item_id else item
                        for item in document[row.category]
                    ]
                    row.content = {**row.content, "review": draft}

            change = DefinitionChangeRow(
                model_id=model_id,
                target_id=saved["id"],
                kind="outcome" if group == "outcomes" else "observation",
                changed_by=body.changed_by,
                changed_at=datetime.now(UTC).isoformat(timespec="microseconds"),
                operation="create" if creating else "update",
                before=existing,
                after=saved,
            )
            model.document = document
            session.add(change)
            session.flush()
            return {
                "content": saved,
                "affected_item_ids": sorted(affected),
                "change": _change_view(change),
            }

    @app.post("/api/models/{id}/outcomes", status_code=201)
    def create_outcome(id: str, body: DefinitionBody):
        return write_definition(id, "outcomes", body)

    @app.put("/api/models/{id}/outcomes/{outcome_id}")
    def replace_outcome(id: str, outcome_id: str, body: DefinitionBody):
        return write_definition(id, "outcomes", body, outcome_id)

    @app.post("/api/models/{id}/observations", status_code=201)
    def create_observation(id: str, body: DefinitionBody):
        return write_definition(id, "observations", body)

    @app.put("/api/models/{id}/observations/{observation_id}")
    def replace_observation(id: str, observation_id: str, body: DefinitionBody):
        return write_definition(id, "observations", body, observation_id)

    @app.get("/api/models/{id}/definition-changes")
    def list_definition_changes(id: str, target_id: str | None = None):
        with Session(engine) as session:
            get_model(session, id)
            query = select(DefinitionChangeRow).where(DefinitionChangeRow.model_id == id)
            if target_id is not None:
                query = query.where(DefinitionChangeRow.target_id == target_id)
            rows = session.scalars(
                query.order_by(DefinitionChangeRow.changed_at.desc(), DefinitionChangeRow.id.desc())
            )
            return [
                _change_view(row) for row in rows if target_id is None or row.target_id == target_id
            ]
