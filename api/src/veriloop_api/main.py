"""VeriLoop T11.1 需求模型、评审及不可变基线接口。"""

from __future__ import annotations

import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from uuid import uuid4

import yaml
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import veriloop
from veriloop.design.derive import derive as derive_cases
from veriloop.model.codec import baseline_diff, canonical_json, content_hash, load_yaml
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.validation import validate_model
from veriloop_api.custom_methods import install_custom_method_routes
from veriloop_api.db.models import (
    BaselineRow,
    ConstraintItemRow,
    DerivationRow,
    ExecutionRow,
    ModelRow,
    RequirementRow,
    ReviewRecordRow,
    ScriptRow,
    TestCaseRow,
    TestRunRow,
    TraceLinkRow,
)
from veriloop_api.db.session import make_engine, migrate
from veriloop_api.definition_changes import install_definition_change_routes
from veriloop_api.model_changes import (
    GROUPS,
    install_model_change_routes,
    refined_requirements,
    usable_change_request,
)

logger = logging.getLogger("veriloop_api")


def get_deriver():
    return derive_cases


DERIVER_DEPENDENCY = Depends(get_deriver)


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
        refined = refined_requirements(doc)
        model_id = str(uuid4())
        with Session(engine) as session, session.begin():
            session.add(
                ModelRow(id=model_id, document=doc, imported_at=datetime.now(UTC).isoformat())
            )
            session.flush()
            for item in doc["requirements"]:
                session.add(
                    RequirementRow(
                        model_id=model_id,
                        item_id=item["id"],
                        text=item["text"],
                        status="已精化" if item["id"] in refined else "未精化",
                    )
                )
            for group in GROUPS:
                for item in doc[group]:
                    session.add(
                        ConstraintItemRow(
                            model_id=model_id, item_id=item["id"], category=group, content=item
                        )
                    )
        return {"id": model_id, "model": doc}

    @app.get("/api/models")
    def list_models():
        with Session(engine) as session:
            rows = session.scalars(
                select(ModelRow).order_by(ModelRow.imported_at.desc(), ModelRow.id)
            ).all()
            result = []
            for row in rows:
                items = [item for group in GROUPS for item in row.document[group]]
                counts = {status: 0 for status in ("draft", "approved", "rejected", "needs_change")}
                for item in items:
                    counts[item["review"]["status"]] += 1
                latest = session.scalar(
                    select(BaselineRow.id)
                    .where(BaselineRow.model_id == row.id)
                    .order_by(BaselineRow.created_at.desc(), BaselineRow.id.desc())
                    .limit(1)
                )
                result.append(
                    {
                        "id": row.id,
                        "imported_at": row.imported_at,
                        "requirement_count": len(row.document["requirements"]),
                        "item_count": len(items),
                        "review_counts": counts,
                        "latest_baseline_id": latest,
                    }
                )
            return result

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
            if data.parent:
                parent = session.get(BaselineRow, data.parent)
                if parent is None:
                    raise HTTPException(404, detail="父基线不存在")
                if parent.model_id != id:
                    raise HTTPException(409, detail="父基线不属于当前模型")
            change = None
            if previous or data.change_request is not None:
                change = usable_change_request(session, data.change_request, id)
                if not data.parent:
                    raise HTTPException(409, detail="非首个基线须指定父基线")
                if change.content["from_baseline"] != data.parent:
                    raise HTTPException(422, detail="变更请求的源基线必须与父基线一致")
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
                change_request=change.id if change else None,
                content_hash=content_hash(snapshot),
                snapshot=snapshot,
            )
            session.add(row)
            if change is not None:
                change.content = {**change.content, "to_baseline": row.id}
            try:
                session.flush()
            except IntegrityError as exc:
                raise HTTPException(409, detail="基线编号已存在或数据库约束冲突") from exc
            return baseline_view(row)

    @app.get("/api/models/{id}/baselines")
    def list_baselines(id: str):
        with Session(engine) as session:
            get_model(session, id)
            rows = session.scalars(
                select(BaselineRow)
                .where(BaselineRow.model_id == id)
                .order_by(BaselineRow.created_at, BaselineRow.id)
            ).all()
            result = []
            for row in rows:
                derivation = session.get(DerivationRow, row.id)
                summary = baseline_view(row)
                del summary["snapshot"]
                summary["derived_at"] = derivation.derived_at if derivation else None
                summary["derived"] = derivation is not None
                result.append(summary)
            return result

    def baseline_view(row):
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

    def invalid_case(baseline, case, seen):
        snapshot = baseline.snapshot
        if case.baseline != baseline.id:
            return f"baseline 为 {case.baseline}，应为 {baseline.id}"
        group, source_kind = {
            "ST": ("state_machines", "状态机"),
            "DT": ("decision_tables", "判定表"),
        }.get(case.method, ("domains", "字段域"))
        source = next((item for item in snapshot[group] if item["id"] == case.constraint), None)
        if source is None:
            return f"constraint {case.constraint} 不在基线的{source_kind}中"
        if case.method == "DT":
            rule = case.derivation.get("rule")
            conditions = case.derivation.get("conditions")
            if (
                not isinstance(rule, str)
                or not isinstance(conditions, dict)
                or any(not isinstance(value, str) for value in conditions.values())
                or case.inputs
                or case.preconditions
            ):
                return "DT 用例须声明规则和条件取值，且 inputs 与 preconditions 须为空"
        if case.expected not in {item["id"] for item in snapshot["outcomes"]}:
            return f"expected {case.expected} 不在基线的预期结果中"
        requirements = {item["id"] for item in snapshot["requirements"]}
        missing = [req for req in case.requirements if req not in requirements]
        if missing:
            return f"requirements 中的 {', '.join(missing)} 不在基线中"
        if case.requirements != source["refines"]:
            return f"requirements 与{source_kind} {case.constraint} 的 refines 不一致或顺序不同"
        if case.id in seen:
            return "用例编号重复"
        return None

    def cases_for(session, baseline, method=None, constraint=None, requirement=None):
        query = (
            select(TestCaseRow)
            .where(TestCaseRow.baseline_id == baseline.id)
            .order_by(TestCaseRow.position)
        )
        outcomes = {item["id"]: item for item in baseline.snapshot["outcomes"]}
        result = []
        for row in session.scalars(query):
            case = row.content
            if method and case["method"] != method:
                continue
            if constraint and case["constraint"] != constraint:
                continue
            if requirement and requirement not in case["requirements"]:
                continue
            result.append({"test_case": case, "outcome": outcomes[case["expected"]]})
        return result

    @app.post("/api/baselines/{id}/derivations")
    def derive(id: str, replace: bool = False, deriver=DERIVER_DEPENDENCY):
        with Session(engine) as session, session.begin():
            if engine.dialect.name == "sqlite":
                session.execute(text("BEGIN IMMEDIATE"))
            baseline = session.scalar(
                select(BaselineRow).where(BaselineRow.id == id).with_for_update()
            )
            if baseline is None:
                raise HTTPException(404, detail="基线不存在")
            existing = session.get(DerivationRow, id)
            if existing is not None and replace:
                protected = session.scalar(
                    select(ExecutionRow.id)
                    .join(TestCaseRow, ExecutionRow.case_pk == TestCaseRow.pk)
                    .where(TestCaseRow.baseline_id == id)
                    .limit(1)
                )
                running = session.scalar(
                    select(TestRunRow.id)
                    .where(TestRunRow.baseline_id == id, TestRunRow.status == "running")
                    .limit(1)
                )
                if protected or running:
                    raise HTTPException(409, detail="基线已有执行记录或正在运行，不能替换用例")
                # SPEC-009 第 5 节：脚本与审查记录是审计数据，已有脚本时同样不能替换。
                if session.scalar(select(ScriptRow.id).where(ScriptRow.baseline_id == id).limit(1)):
                    raise HTTPException(409, detail="基线用例已有接口脚本，不能替换用例")
                session.execute(delete(TestCaseRow).where(TestCaseRow.baseline_id == id))
                session.execute(
                    delete(TraceLinkRow).where(
                        TraceLinkRow.baseline_id == id, TraceLinkRow.kind == "derives"
                    )
                )
                session.delete(existing)
                session.flush()
                existing = None
            if existing is None:
                try:
                    generated = deriver(ConstraintModel.model_validate(baseline.snapshot), id)
                except NotImplementedError as exc:
                    raise HTTPException(501, detail="推导算法尚未实现") from exc
                seen = set()
                for position, raw in enumerate(generated):
                    try:
                        case = TestCase.model_validate(raw)
                    except ValidationError as exc:
                        logger.error(
                            "基线 %s 第 %d 条推导结果不符合用例契约：%s", id, position, exc
                        )
                        raise HTTPException(500, detail="推导结果不符合用例契约") from exc
                    reason = invalid_case(baseline, case, seen)
                    if reason:
                        logger.error("基线 %s 的推导结果 %s 无效：%s", id, case.id, reason)
                        raise HTTPException(500, detail=f"推导结果 {case.id} 无效：{reason}")
                    seen.add(case.id)
                    session.add(
                        TestCaseRow(
                            baseline_id=id,
                            case_id=case.id,
                            position=position,
                            content=case.model_dump(mode="json"),
                        )
                    )
                    session.add(
                        TraceLinkRow(
                            baseline_id=id, source=case.constraint, target=case.id, kind="derives"
                        )
                    )
                session.add(DerivationRow(baseline_id=id, derived_at=datetime.now(UTC).isoformat()))
                session.flush()
            return cases_for(session, baseline)

    @app.get("/api/baselines/{id}/test-cases")
    def test_cases(
        id: str,
        method: str | None = None,
        constraint: str | None = None,
        requirement: str | None = None,
    ):
        with Session(engine) as session:
            return cases_for(session, get_baseline(session, id), method, constraint, requirement)

    @app.get("/api/baselines/{id}")
    def baseline(id: str):
        with Session(engine) as session:
            return baseline_view(get_baseline(session, id))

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

    from veriloop_api.defects import install_defect_routes
    from veriloop_api.impact_routes import install_impact_routes
    from veriloop_api.metrics import install_metrics_routes
    from veriloop_api.runs import install_run_routes
    from veriloop_api.scripts import install_script_routes
    from veriloop_api.trace_routes import install_trace_routes

    install_run_routes(app, engine)
    install_script_routes(app, engine)
    install_defect_routes(app, engine)
    install_trace_routes(app, engine)
    install_impact_routes(app, engine)
    install_metrics_routes(app, engine)
    install_model_change_routes(app, engine, get_model)
    install_definition_change_routes(app, engine, get_model)
    install_custom_method_routes(app, engine, get_model, get_baseline)
    return app


app = create_app()
