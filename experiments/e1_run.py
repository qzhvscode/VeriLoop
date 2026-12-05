"""E1 一轮运行：A 组走 VeriLoop 运行接口，B 组用同一执行器和 M2 在进程内运行（实验方案第 2.3 节）。

用法：
    uv run python experiments/e1_run.py --group A --baseline TL-B1 --round clean
    uv run python experiments/e1_run.py --group B --baseline TL-B1 --round 3 \
        --generation experiments/results/E1/2026-12-08-B-generation.json

`--round` 只写 clean 或轮次序号，不写故障编号；轮次与故障的对应关系只记在负责人的记录表里。
本脚本不调用故障开关接口：所有请求都经过 `vlexp.guarded_client`，访问开关路径会直接报错。
A 组的靶场由 API 的 `VERILOOP_TRAINLAB_URL` 决定；B 组读取本进程的 `VERILOOP_TRAINLAB_URL`，
两者须指向同一实例。
"""

from __future__ import annotations

import argparse
import copy
import os
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import httpx
import vlexp

from veriloop.adapters.trainlab_target import TrainLabTarget
from veriloop.execution import Executor
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.oracle.judge import judge

ROUND = re.compile(r"^(clean|[1-9][0-9]?)$")


def run_a(api: httpx.Client, baseline: str) -> dict[str, Any]:
    response = api.post(f"/api/baselines/{baseline}/runs", json={}, timeout=1800)
    response.raise_for_status()
    run = response.json()
    executions = api.get(f"/api/runs/{run['id']}/executions").json()
    cases = api.get(f"/api/baselines/{baseline}/test-cases").json()
    return {
        "run": run,
        "executions": executions,
        "skipped": run["skipped"],
        "case_requirements": {c["test_case"]["id"]: c["test_case"]["requirements"] for c in cases},
    }


def b_model_and_cases(
    snapshot: dict[str, Any], generated: list[dict[str, Any]], baseline: str
) -> tuple[ConstraintModel, list[TestCase], list[dict[str, str]]]:
    """把 B 组用例转成 TestCase，自带的预期转成临时 Outcome（实验方案第 2.2 节第 3 条）。"""
    document = copy.deepcopy(snapshot)
    cases, unsupported = [], []
    for item in generated:
        constraint = vlexp.b_case_constraint(item, snapshot)
        if constraint is None:
            unsupported.append(
                {"case_id": item["id"], "reason": "执行器不支持：输入变量没有唯一对应的字段域"}
            )
            continue
        outcome_id = f"out.e1b.{item['id']}"
        expected = item["expected"]
        document["outcomes"].append(
            {
                "id": outcome_id,
                "kind": expected["kind"],
                "http_status": expected.get("http_status"),
                "error_code": expected.get("error_code"),
                "assertions": expected.get("assertions", []),
            }
        )
        cases.append(
            TestCase(
                id=item["id"],
                method="ECP",
                constraint=constraint,
                requirements=[item["requirement"]],
                derivation={"source": "llm"},
                derivation_key=item["id"],
                inputs={k: str(v) for k, v in item["inputs"].items()},
                preconditions=[],
                expected=outcome_id,
                baseline=baseline,
            )
        )
    return ConstraintModel.model_validate(document), cases, unsupported


def run_b(api: httpx.Client, baseline: str, generation: Path) -> dict[str, Any]:
    snapshot = api.get(f"/api/baselines/{baseline}").json()["snapshot"]
    generated = vlexp.load(generation)
    model, cases, unsupported = b_model_and_cases(snapshot, generated["valid_cases"], baseline)
    target = os.environ.get("VERILOOP_TRAINLAB_URL")
    if not target:
        sys.exit("B 组需要设置 VERILOOP_TRAINLAB_URL，并与 API 使用的靶场相同")
    executions = []
    with vlexp.guarded_client(target) as client:
        lab = TrainLabTarget(
            client, transport_error=httpx.TransportError, timeout_error=httpx.TimeoutException
        )

        # 需澄清需求集合按空集处理：B 组用例不经过需求评审
        def judge_case(case, model, prep, actual):
            return judge(case, model, prep, actual, frozenset())

        executor = Executor(model, lab, judge_case)
        for case in cases:
            started_at = vlexp.now()
            result = executor.run(case)
            executions.append(
                {
                    "case_id": case.id,
                    "requirements": case.requirements,
                    "constraint": case.constraint,
                    "started_at": started_at,
                    "finished_at": vlexp.now(),
                    "prep": result.prep.model_dump(mode="json"),
                    "actual": result.actual.model_dump(mode="json") if result.actual else None,
                    "verdict": result.verdict.verdict if result.verdict else None,
                    "verdict_detail": (
                        result.verdict.model_dump(mode="json") if result.verdict else None
                    ),
                }
            )
    return {
        "run": {"target": target, "generation": generation.name},
        "executions": executions,
        "skipped": unsupported,
        "case_requirements": {c.id: c.requirements for c in cases},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--group", choices=["A", "B"], required=True)
    parser.add_argument("--baseline", required=True)
    parser.add_argument("--round", required=True, help="clean 或轮次序号 1～99")
    parser.add_argument("--generation", type=Path, help="B 组：e1_generate.py 的输出文件")
    args = parser.parse_args()
    if not ROUND.match(args.round):
        sys.exit("--round 只能是 clean 或轮次序号")
    if args.group == "B" and args.generation is None:
        sys.exit("B 组需要 --generation")

    started_at = vlexp.now()
    with vlexp.guarded_client(vlexp.api_url(), timeout=1800) as api:
        snapshot = api.get(f"/api/baselines/{args.baseline}").json()["snapshot"]
        requirement_ids = [r["id"] for r in snapshot["requirements"]]
        if args.group == "A":
            data = run_a(api, args.baseline)
        else:
            data = run_b(api, args.baseline, args.generation)
    counts = {v: 0 for v in vlexp.VERDICTS}
    for verdict in vlexp.verdicts(data).values():
        counts[verdict] += 1
    path = vlexp.RESULTS / "E1" / f"{started_at[:10]}-{args.group}-{args.round}.json"
    vlexp.save(
        path,
        {
            "experiment": "E1",
            "group": args.group,
            "round": args.round,
            "baseline": args.baseline,
            "started_at": started_at,
            "finished_at": vlexp.now(),
            "git_commit": vlexp.git_commit(),
            "counts": counts,
            "requirement_ids": requirement_ids,
            **data,
        },
    )
    print(f"已保存 {path}：{counts}")


if __name__ == "__main__":
    main()
