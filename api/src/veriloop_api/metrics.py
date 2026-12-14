"""Read-only baseline and run metrics (SPEC-008)."""

from decimal import ROUND_HALF_UP, Decimal

from fastapi import FastAPI, HTTPException
from sqlalchemy import Engine, func, select, text
from sqlalchemy.orm import Session

from veriloop_api.db.models import (
    BaselineRow,
    DefectRow,
    ExecutionRow,
    TestCaseRow,
    TestRunRow,
    TraceLinkRow,
)
from veriloop_api.runs import load_run_executions, summarize_run

REQUIREMENT_DESIGN = "基线中至少有一条推导用例的需求数 ÷ 基线需求总数"
REQUIREMENT_EXECUTION = (
    "本次运行中至少有一条用例得出 PASS 或 FAIL 的需求数 ÷ 基线需求总数；"
    "ERROR、BLOCKED、INCONCLUSIVE、SKIPPED 不计入"
)
VERDICTS_DEFINITION = (
    "六类结论按有效结论统计，有更正时取更正后的结论；SKIPPED 为未执行的用例，"
    "pending 为已执行但尚无结论的记录。"
)
DEFECTS_DEFINITION = (
    '缺陷只由 FAIL 产生（T14.3），ERROR 等其他结论不产生缺陷；"未关闭"指待确认和已确认'
)
DEFECT_STATUSES = ("待确认", "已确认", "已撤销", "已关闭")
METHODS = (
    (
        "partition",
        "ECP",
        "划分",
        "声明的划分中有对应等价类用例的数量 ÷ 声明的划分总数；M1 自动补出的补集无效类不计入",
    ),
    (
        "boundary",
        "BVA",
        "边界点",
        "边界点由 M1 按 SPEC-002 第 5 节产生，设计层面恒为 100%；"
        "执行层面为得出 PASS 或 FAIL 的边界点数 ÷ 边界点总数",
    ),
    ("rule", "DT", "判定规则", "有对应判定表用例的规则数 ÷ 规则总数"),
    ("transition", "ST", "状态迁移", "有对应状态转换用例的迁移数 ÷ 迁移总数"),
    ("illegal_event", "ST", "非法事件", "有对应用例的非法事件组合数 ÷ 非法事件组合总数"),
)


def _ratio(covered: int, total: int, definition: str) -> dict:
    ratio = (
        (Decimal(covered) / total).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        if total
        else None
    )
    return {
        "covered": covered,
        "total": total,
        "ratio": str(ratio) if ratio is not None else None,
        "definition": definition,
    }


def _population(snapshot: dict, cases: dict[str, TestCaseRow]) -> dict[str, set]:
    states = set()
    for machine in snapshot["state_machines"]:
        existing = {(entry["source"], entry["event"]) for entry in machine["transitions"]}
        states.update(
            (machine["id"], state["name"], event)
            for state in machine["states"]
            for event in machine["events"]
            if (state["name"], event) not in existing
        )
    return {
        "requirements": {row["id"] for row in snapshot["requirements"]},
        "partition": {
            (domain["id"], part["name"])
            for domain in snapshot["domains"]
            for part in domain["partitions"]
        },
        # 边界点总体只算内置 BVA 用例；自定义方法（如健壮边界值）的点不改变 SPEC-008 口径
        "boundary": {
            case.case_id
            for case in cases.values()
            if case.content["method"] == "BVA"
            and not case.content["derivation"].get("custom_method")
        },
        "rule": {
            (table["id"], rule["id"])
            for table in snapshot["decision_tables"]
            for rule in table["rules"]
        },
        "transition": {
            transition["id"]
            for machine in snapshot["state_machines"]
            for transition in machine["transitions"]
        },
        "illegal_event": states,
    }


def _coverage(cases, population: dict[str, set], *, execution: bool) -> tuple[dict, list[dict]]:
    covered: dict[str, set] = {key: set() for key in population}
    for row in cases:
        case = row.content
        covered["requirements"].update(case["requirements"])
        details, origin = case["derivation"], case["constraint"]
        match case["method"]:
            case "ECP":
                covered["partition"].add((origin, details.get("class")))
            case "BVA":
                covered["boundary"].add(row.case_id)
            case "DT":
                covered["rule"].add((origin, details.get("rule")))
            case "ST":
                if details.get("kind") == "transition":
                    covered["transition"].add(details.get("transition"))
                elif details.get("kind") == "illegal_event":
                    covered["illegal_event"].add(
                        (origin, details.get("state"), details.get("event"))
                    )

    def ratio(key, definition):
        return _ratio(len(population[key] & covered[key]), len(population[key]), definition)

    requirements = ratio("requirements", REQUIREMENT_EXECUTION if execution else REQUIREMENT_DESIGN)
    methods = [
        {
            "key": key,
            "method": method,
            "item": label,
            "execution" if execution else "design": ratio(key, definition),
        }
        for key, method, label, definition in METHODS
    ]
    return requirements, methods


def _latest_finished(
    session: Session, baseline_id: str, before: str | None = None
) -> TestRunRow | None:
    has_records = select(ExecutionRow.id).where(ExecutionRow.run_id == TestRunRow.id).exists()
    query = select(TestRunRow).where(
        TestRunRow.baseline_id == baseline_id, TestRunRow.status == "finished", has_records
    )
    if before is not None:
        query = query.where(TestRunRow.started_at < before)
    return session.scalar(
        query.order_by(TestRunRow.started_at.desc(), TestRunRow.id.desc()).limit(1)
    )


def _execution_metrics(session: Session, run: TestRunRow, cases, population) -> dict:
    records = load_run_executions(session, run.id)
    covered_cases = [
        case
        for execution, case in records
        if (execution.corrected_verdict or execution.verdict) in {"PASS", "FAIL"}
    ]
    requirements, methods = _coverage(covered_cases, population, execution=True)
    verdicts, _ = summarize_run(run, records, cases)
    return {
        "run_id": run.id,
        "requirement_coverage": requirements,
        "method_coverage": methods,
        "verdicts": verdicts,
    }


def _defect_metrics(session: Session, baseline_id: str, run: TestRunRow | None) -> dict:
    counts = dict.fromkeys(DEFECT_STATUSES, 0)
    for status, count in session.execute(
        select(DefectRow.status, func.count(DefectRow.id))
        .join(ExecutionRow)
        .join(TestRunRow)
        .where(TestRunRow.baseline_id == baseline_id)
        .group_by(DefectRow.status)
    ):
        counts[status] = count
    created = None
    if run is not None:
        created = session.scalar(
            select(func.count(func.distinct(DefectRow.id)))
            .join(TraceLinkRow, TraceLinkRow.target == DefectRow.id)
            .join(ExecutionRow, ExecutionRow.id == TraceLinkRow.source)
            .where(
                TraceLinkRow.baseline_id == baseline_id,
                TraceLinkRow.kind == "detects",
                ExecutionRow.run_id == run.id,
                DefectRow.execution_id == ExecutionRow.id,
            )
        )
    return {
        "created_in_run": created,
        "open": counts["待确认"] + counts["已确认"],
        "by_status": counts,
        "definition": DEFECTS_DEFINITION,
    }


def install_metrics_routes(app: FastAPI, engine: Engine | None) -> None:
    """Expose the SPEC-008 read-only metrics endpoint."""

    @app.get("/api/baselines/{id}/metrics")
    def metrics(id: str, run_id: str | None = None) -> dict:
        with Session(engine) as session, session.begin():
            if engine.dialect.name == "sqlite":
                session.execute(text("BEGIN"))
            baseline = session.get(BaselineRow, id)
            if baseline is None:
                raise HTTPException(404, detail="基线不存在")
            if run_id is None:
                run = _latest_finished(session, id)
            else:
                run = session.get(TestRunRow, run_id)
                if run is None or run.baseline_id != id:
                    raise HTTPException(404, detail="运行不存在或不属于当前基线")
            cases = {
                case.case_id: case
                for case in session.scalars(
                    select(TestCaseRow).where(TestCaseRow.baseline_id == id)
                )
            }
            population = _population(baseline.snapshot, cases)
            requirements, methods = _coverage(cases.values(), population, execution=False)
            previous = current = None
            if run is not None:
                current = _execution_metrics(session, run, cases, population)
                earlier_run = _latest_finished(session, id, before=run.started_at)
                if earlier_run is not None:
                    previous = _execution_metrics(session, earlier_run, cases, population)
            return {
                "baseline_id": id,
                "run_id": run.id if run is not None else None,
                "requirement_coverage": {
                    "design": requirements,
                    "execution": current["requirement_coverage"] if current else None,
                },
                "method_coverage": [
                    {
                        **row,
                        "execution": current["method_coverage"][index]["execution"]
                        if current
                        else None,
                    }
                    for index, row in enumerate(methods)
                ],
                "verdicts": current["verdicts"] if current else None,
                "verdicts_definition": VERDICTS_DEFINITION if current else None,
                "defects": _defect_metrics(session, id, run),
                "previous": previous,
            }
