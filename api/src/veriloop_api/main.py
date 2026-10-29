"""VeriLoop T11.1 需求模型、评审及不可变基线接口。"""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import uuid4

import yaml
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import veriloop
from veriloop.model.codec import baseline_diff, canonical_json, content_hash, load_yaml
from veriloop.model.schema import ConstraintModel
from veriloop.model.validation import validate_model
from veriloop_api.db.models import (
    BaselineRow,
    ConstraintItemRow,
    ModelRow,
    RequirementRow,
    ReviewRecordRow,
)
from veriloop_api.db.session import make_engine, migrate

GROUPS = ("variables", "domains", "decision_tables", "state_machines")


class ReviewInput(BaseModel):
    decision: str
    reviewer: str = Field(min_length=1)
    comment: str


class BaselineInput(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]*-B[1-9][0-9]*$")
    approved_by: str = Field(min_length=1)
    parent: str | None = None
    change_request: str | None = None


def create_app(db_url: str | None = None) -> FastAPI:
    url = db_url or os.environ.get("VERILOOP_DB_URL")
    engine = make_engine(url) if url else None

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if engine is None:
            raise RuntimeError("请配置 VERILOOP_DB_URL 后启动服务")
        migrate(engine)
        yield
        engine.dispose()

    app = FastAPI(title="VeriLoop API", version=veriloop.__version__, lifespan=lifespan)
    app.state.engine = engine

    @app.get("/health")
    def health():
        return {"status": "ok", "version": veriloop.__version__}

    def get_model(session, model_id, lock=False):
        query = select(ModelRow).where(ModelRow.id == model_id)
        row = session.scalar(query.with_for_update() if lock else query)
        if row is None:
            raise HTTPException(404, detail="模型不存在")
        return row

    @app.post("/api/models", status_code=201)
    async def import_model(request: Request):
        try:
            if request.headers.get("content-type", "").startswith("multipart/form-data"):
                form = await request.form()
                upload = form.get("file")
                if upload is None or not hasattr(upload, "read"):
                    raise ValueError("缺少 YAML 文件")
                raw = (await upload.read()).decode("utf-8")
            else:
                raw = (await request.body()).decode("utf-8")
            data = load_yaml(raw)
        except (UnicodeError, yaml.YAMLError, ValueError) as exc:
            raise HTTPException(422, detail="YAML 格式错误") from exc
        errors = validate_model(data)
        if errors:
            return JSONResponse(status_code=422, content={"errors": errors})
        model = ConstraintModel.model_validate(data)
        # New imports are untrusted: client-provided approval must not establish a baseline.
        for group in GROUPS:
            for item in getattr(model, group):
                if item.review.status != "draft":
                    raise HTTPException(422, detail="导入条目必须为草稿，评审需通过接口追加")
        doc = json.loads(canonical_json(model))
        model_id = str(uuid4())
        with Session(engine) as session, session.begin():
            session.add(ModelRow(id=model_id, document=doc))
            session.flush()
            for item in doc["requirements"]:
                session.add(
                    RequirementRow(model_id=model_id, item_id=item["id"], text=item["text"])
                )
            for group in GROUPS:
                for item in doc[group]:
                    session.add(
                        ConstraintItemRow(
                            model_id=model_id, item_id=item["id"], category=group, content=item
                        )
                    )
        return {"id": model_id, "model": doc}

    @app.get("/api/models/{id}")
    def model_detail(id: str):
        with Session(engine) as session:
            return {"id": id, "model": get_model(session, id).document}

    @app.get("/api/models/{id}/items")
    def items(id: str, category: str | None = None):
        with Session(engine) as session:
            get_model(session, id)
            query = select(ConstraintItemRow).where(ConstraintItemRow.model_id == id)
            if category is not None:
                if category not in GROUPS:
                    raise HTTPException(422, detail="条目类别无效")
                query = query.where(ConstraintItemRow.category == category)
            return [
                {"category": item.category, "content": item.content}
                for item in session.scalars(query.order_by(ConstraintItemRow.item_id))
            ]

    @app.post("/api/models/{id}/validate")
    def validate(id: str):
        with Session(engine) as session:
            errors = validate_model(get_model(session, id).document)
            return {"valid": not errors, "errors": errors}

    @app.post("/api/models/{id}/items/{item_id}/reviews", status_code=201)
    def review(id: str, item_id: str, data: ReviewInput):
        if data.decision not in ("approved", "rejected", "needs_change"):
            raise HTTPException(422, detail="评审决定无效")
        with Session(engine) as session, session.begin():
            if engine.dialect.name == "sqlite":
                session.execute(text("BEGIN IMMEDIATE"))
            model = get_model(session, id, lock=True)
            item = session.scalar(
                select(ConstraintItemRow)
                .where(ConstraintItemRow.model_id == id, ConstraintItemRow.item_id == item_id)
                .with_for_update()
            )
            if item is None:
                raise HTTPException(404, detail="条目不存在")
            now = datetime.now(UTC).isoformat()
            session.add(
                ReviewRecordRow(
                    item_pk=item.pk,
                    decision=data.decision,
                    reviewer=data.reviewer,
                    at=now,
                    comment=data.comment,
                )
            )
            document = dict(model.document)
            content = dict(item.content)
            content["review"] = {
                "status": data.decision,
                "reviewer": data.reviewer,
                "at": now,
                "comment": data.comment,
            }
            item.content = content
            document[item.category] = [
                content if x["id"] == item_id else x for x in document[item.category]
            ]
            model.document = document
        return {
            "item_id": item_id,
            "decision": data.decision,
            "reviewer": data.reviewer,
            "at": now,
            "comment": data.comment,
        }

    @app.post("/api/models/{id}/baselines", status_code=201)
    def create_baseline(id: str, data: BaselineInput):
        with Session(engine) as session, session.begin():
            if engine.dialect.name == "sqlite":
                session.execute(text("BEGIN IMMEDIATE"))
            model = get_model(session, id, lock=True)
            if session.get(BaselineRow, data.id) is not None:
                raise HTTPException(409, detail="基线编号已存在")
            previous = session.scalar(
                select(BaselineRow.id).where(BaselineRow.model_id == id).limit(1)
            )
            if previous and (
                not data.parent or not data.change_request or not data.change_request.strip()
            ):
                raise HTTPException(409, detail="非首个基线须指定父基线和变更请求")
            if data.parent:
                parent = session.get(BaselineRow, data.parent)
                if parent is None:
                    raise HTTPException(404, detail="父基线不存在")
                if parent.model_id != id:
                    raise HTTPException(409, detail="父基线不属于当前模型")
            errors = validate_model(model.document, for_baseline=True)
            if errors:
                return JSONResponse(status_code=409, content={"errors": errors})
            snapshot = json.loads(canonical_json(model.document))
            row = BaselineRow(
                id=data.id,
                model_id=id,
                parent=data.parent,
                created_at=datetime.now(UTC).isoformat(),
                approved_by=data.approved_by,
                change_request=data.change_request,
                content_hash=content_hash(snapshot),
                snapshot=snapshot,
            )
            session.add(row)
            try:
                session.flush()
            except IntegrityError as exc:
                raise HTTPException(409, detail="基线编号已存在或数据库约束冲突") from exc
            return {
                "id": row.id,
                "parent": row.parent,
                "created_at": row.created_at,
                "approved_by": row.approved_by,
                "change_request": row.change_request,
                "content_hash": row.content_hash,
                "snapshot": row.snapshot,
            }

    def get_baseline(session, id):
        row = session.get(BaselineRow, id)
        if row is None:
            raise HTTPException(404, detail="基线不存在")
        return row

    @app.get("/api/baselines/{id}")
    def baseline(id: str):
        with Session(engine) as session:
            row = get_baseline(session, id)
            return {
                "id": row.id,
                "parent": row.parent,
                "created_at": row.created_at,
                "approved_by": row.approved_by,
                "change_request": row.change_request,
                "content_hash": row.content_hash,
                "snapshot": row.snapshot,
            }

    @app.api_route("/api/baselines/{id}", methods=["PUT", "PATCH", "DELETE"])
    def baseline_immutable(id: str):
        with Session(engine) as session:
            get_baseline(session, id)
        raise HTTPException(409, detail="基线不可修改")

    @app.get("/api/baselines/{a}/diff/{b}")
    def diff(a: str, b: str):
        with Session(engine) as session:
            return baseline_diff(
                get_baseline(session, a).snapshot, get_baseline(session, b).snapshot
            )

    return app


app = create_app()
