"""Edit working model data and register changes before creating new baselines."""

import json
import re
from datetime import UTC, datetime
from typing import Annotated

from fastapi import HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from veriloop.model.codec import canonical_json
from veriloop.model.schema import Review
from veriloop.model.validation import validate_model
from veriloop_api.db.models import BaselineRow, ChangeRequestRow, ConstraintItemRow, RequirementRow

GROUPS = ("variables", "domains", "decision_tables", "state_machines")
type NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class ClarificationInput(BaseModel):
    question: NonBlank


class RequirementInput(BaseModel):
    text: str = Field(min_length=1)
    change_request: str | None = None


class ChangeRequestInput(BaseModel):
    problem: NonBlank
    change: NonBlank
    affected: list[NonBlank] = Field(min_length=1)
    from_baseline: NonBlank | None = None


def refined_requirements(document: dict) -> set[str]:
    """Return IDs referenced by current constraint items."""
    return {req for group in GROUPS for item in document[group] for req in item["refines"]}


def usable_change_request(session: Session, identifier: str | None, model_id: str):
    """Load an unbound, nonlegacy change request belonging to the working model."""
    row = (
        session.get(ChangeRequestRow, identifier.strip())
        if identifier and identifier.strip()
        else None
    )
    if (
        row is None
        or row.model_id != model_id
        or row.content.get("legacy")
        or row.content.get("to_baseline") is not None
    ):
        raise HTTPException(422, detail="须指定当前模型尚未绑定目标基线的有效变更请求")
    return row


def _begin_write(session: Session) -> None:
    if session.bind.dialect.name == "sqlite":
        session.execute(text("BEGIN IMMEDIATE"))


def _replace_item(document, group, identifier, content):
    return {
        **document,
        group: [content if item["id"] == identifier else item for item in document[group]],
    }


def _requirement(session, model_id, req_id):
    row = session.scalar(
        select(RequirementRow).where(
            RequirementRow.model_id == model_id, RequirementRow.item_id == req_id
        )
    )
    if row is None:
        raise HTTPException(404, detail="需求不存在")
    return row


def _requirement_view(row: RequirementRow) -> dict:
    return {
        "id": row.item_id,
        "text": row.text,
        "status": row.status,
        "clarification_question": row.clarification_question,
    }


def _next_code(session: Session) -> str:
    numbers = (
        int(match[1])
        for code in session.scalars(select(ChangeRequestRow.id))
        if (match := re.fullmatch(r"CR-([0-9]+)", code, flags=re.IGNORECASE))
    )
    return f"CR-{max(numbers, default=0) + 1:03d}"


def install_model_change_routes(app, engine, get_model) -> None:
    @app.put("/api/models/{id}/items/{item_id}")
    def edit_item(id: str, item_id: str, data: dict):
        with Session(engine) as session, session.begin():
            _begin_write(session)
            model = get_model(session, id, lock=True)
            item = session.scalar(
                select(ConstraintItemRow).where(
                    ConstraintItemRow.model_id == id, ConstraintItemRow.item_id == item_id
                )
            )
            if item is None:
                raise HTTPException(404, detail="条目不存在")
            if data.get("id") != item_id:
                return JSONResponse(
                    status_code=422,
                    content={
                        "errors": [
                            {
                                "rule": "V1",
                                "path": f"{item.category}.{item_id}.id",
                                "message": "请求中的条目 ID 必须与路径一致",
                            }
                        ]
                    },
                )
            content = {**data, "review": Review(status="draft").model_dump(mode="json")}
            document = _replace_item(model.document, item.category, item_id, content)
            errors = validate_model(document)
            if errors:
                return JSONResponse(status_code=422, content={"errors": errors})
            document = json.loads(canonical_json(document))
            content = next(entry for entry in document[item.category] if entry["id"] == item_id)
            changed_refs = set(item.content["refines"]) ^ set(content["refines"])
            item.content = content
            model.document = document
            if changed_refs:
                refined = refined_requirements(document)
                for requirement in session.scalars(
                    select(RequirementRow).where(
                        RequirementRow.model_id == id,
                        RequirementRow.item_id.in_(changed_refs),
                        RequirementRow.status != "需澄清",
                    )
                ):
                    requirement.status = "已精化" if requirement.item_id in refined else "未精化"
            return {"category": item.category, "content": content, "review_status": "draft"}

    @app.get("/api/models/{id}/requirements")
    def list_requirements(id: str):
        with Session(engine) as session:
            get_model(session, id)
            rows = session.scalars(
                select(RequirementRow)
                .where(RequirementRow.model_id == id)
                .order_by(RequirementRow.item_id)
            )
            return [_requirement_view(row) for row in rows]

    @app.post("/api/models/{id}/requirements/{req_id}/clarification")
    def clarify(id: str, req_id: str, data: ClarificationInput):
        with Session(engine) as session, session.begin():
            _begin_write(session)
            get_model(session, id, lock=True)
            row = _requirement(session, id, req_id)
            if row.status == "需澄清":
                raise HTTPException(409, detail="需求已标记为需澄清")
            row.status = "需澄清"
            row.clarification_question = data.question
            return _requirement_view(row)

    @app.put("/api/models/{id}/requirements/{req_id}")
    def edit_requirement(id: str, req_id: str, data: RequirementInput):
        with Session(engine) as session, session.begin():
            _begin_write(session)
            model = get_model(session, id, lock=True)
            row = _requirement(session, id, req_id)
            if row.text == data.text:
                return _requirement_view(row)
            if not data.text.strip():
                raise HTTPException(422, detail="需求原文不能为空")
            snapshots = session.scalars(
                select(BaselineRow.snapshot).where(BaselineRow.model_id == id)
            )
            if any(
                any(req["id"] == req_id for req in snapshot["requirements"])
                for snapshot in snapshots
            ):
                request = usable_change_request(session, data.change_request, id)
                if req_id not in request.content["affected"]:
                    raise HTTPException(422, detail="变更请求未涉及该需求")
            revised = {"id": req_id, "text": data.text}
            document = _replace_item(model.document, "requirements", req_id, revised)
            errors = validate_model(document)
            if errors:
                return JSONResponse(status_code=422, content={"errors": errors})
            model.document = document
            row.text = data.text
            row.status = "已精化" if req_id in refined_requirements(document) else "未精化"
            row.clarification_question = None
            return _requirement_view(row)

    @app.post("/api/models/{id}/change-requests", status_code=201)
    def create_change_request(id: str, data: ChangeRequestInput):
        for attempt in range(5):
            try:
                with Session(engine) as session, session.begin():
                    _begin_write(session)
                    model = get_model(session, id, lock=True)
                    baselines = select(BaselineRow).where(BaselineRow.model_id == id)
                    latest = session.scalar(
                        baselines.order_by(
                            BaselineRow.created_at.desc(), BaselineRow.id.desc()
                        ).limit(1)
                    )
                    if latest is None:
                        raise HTTPException(409, detail="模型尚无基线")
                    source = data.from_baseline or latest.id
                    if (
                        source != latest.id
                        and session.scalar(baselines.where(BaselineRow.id == source)) is None
                    ):
                        raise HTTPException(422, detail="源基线不属于当前模型")
                    known = {req["id"] for req in model.document["requirements"]}
                    if len(data.affected) != len(set(data.affected)) or set(data.affected) - known:
                        raise HTTPException(422, detail="涉及需求不能重复，且必须属于当前模型")
                    code = _next_code(session)
                    payload = {
                        **data.model_dump(),
                        "id": code,
                        "legacy": False,
                        "from_baseline": source,
                        "to_baseline": None,
                        "created_at": datetime.now(UTC).isoformat(),
                    }
                    session.add(ChangeRequestRow(id=code, model_id=id, content=payload))
                    session.flush()
                    return payload
            except IntegrityError as exc:
                # Concurrent requests for different models may briefly choose the same number.
                if engine.dialect.name != "mysql" or exc.orig.args[0] != 1062:
                    raise
                if attempt == 4:
                    raise HTTPException(503, detail="变更编号分配繁忙，请重试") from exc

    @app.get("/api/models/{id}/change-requests")
    def list_change_requests(id: str):
        with Session(engine) as session:
            get_model(session, id)
            baselines = session.scalars(
                select(BaselineRow).where(
                    BaselineRow.model_id == id, BaselineRow.change_request.is_not(None)
                )
            ).all()
            references = {}
            for baseline in baselines:
                references.setdefault(baseline.change_request, []).append(baseline)
            rows = session.scalars(
                select(ChangeRequestRow).where(
                    or_(
                        ChangeRequestRow.model_id == id,
                        ChangeRequestRow.model_id.is_(None)
                        & ChangeRequestRow.id.in_(list(references)),
                    )
                )
            )
            result = []
            for row in rows:
                if row.model_id is not None:
                    result.append(row.content)
                    continue
                linked = references[row.id]
                parent = linked[0].parent if len(linked) == 1 else None
                target = linked[0].id if len(linked) == 1 else None
                result.append(
                    {
                        "id": row.id,
                        "legacy": True,
                        "problem": None,
                        "change": None,
                        "affected": [],
                        "created_at": None,
                        "from_baseline": parent,
                        "to_baseline": target,
                    }
                )
            return sorted(
                result, key=lambda row: (row["created_at"] or "", row["id"]), reverse=True
            )
