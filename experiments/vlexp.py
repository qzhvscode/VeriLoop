"""实验支持脚本的公共部分（实验方案第 2、3、5 节）。

只产出原始数据，不判断故障是否检出。脚本不调用、也拒绝发出任何故障开关请求。
"""

from __future__ import annotations

import json
import os
import subprocess
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent
# 演练时可指向临时目录，正式实验使用默认的 experiments/results
RESULTS = Path(os.environ.get("VERILOOP_EXPERIMENT_RESULTS", ROOT / "results"))
FAULT_PATH = "/__test__/faults"
VERDICTS = ("PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE", "SKIPPED")


class FaultSwitchBlocked(RuntimeError):
    """实验脚本试图访问故障开关接口。"""


def _refuse_faults(request: httpx.Request) -> None:
    if request.url.path.rstrip("/").startswith(FAULT_PATH):
        raise FaultSwitchBlocked("实验脚本不得访问故障开关接口，开关由负责人手工操作")


def guarded_client(
    base_url: str, *, timeout: float = 30.0, transport: httpx.BaseTransport | None = None
) -> httpx.Client:
    """所有实验 HTTP 请求都经过这个客户端：请求故障开关路径时直接抛错，不发送。"""
    return httpx.Client(
        base_url=base_url,
        timeout=timeout,
        transport=transport,
        event_hooks={"request": [_refuse_faults]},
    )


def api_url() -> str:
    return os.environ.get("VERILOOP_API_URL", "http://127.0.0.1:8000")


def git_commit() -> str:
    try:
        return subprocess.run(
            ["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True, cwd=ROOT
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def now() -> str:
    return datetime.now(UTC).isoformat()


def save(path: Path, data: Mapping[str, Any]) -> Path:
    """原样保存 JSON。目标已存在时拒绝覆盖，避免误删数据（实验方案第 1 节第 4 条）。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        raise FileExistsError(f"{path} 已存在，原始数据不覆盖")
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def load(path: Path) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


# ---------------------------------------------------------------- E1 B 组：生成与校验


def b_group_inputs(snapshot: Mapping[str, Any]) -> dict[str, Any]:
    """给大模型的输入（实验方案第 2.2 节第 1 条）。

    只含需求原文、观察量词表、变量词表（编号、类型、单位、含义）；
    不含 bounds、step、取值集合、划分和预期结果。
    """
    return {
        "requirements": [{"id": r["id"], "text": r["text"]} for r in snapshot["requirements"]],
        "observations": [
            {"id": o["id"], "type": o["type"], "definition": o["definition"]}
            for o in snapshot.get("observations", [])
        ],
        "variables": [
            {
                "id": v["id"],
                "type": v["type"],
                "unit": v.get("unit", ""),
                "definition": v["definition"],
            }
            for v in snapshot["variables"]
            if v.get("control") == "input"
        ],
    }


def validate_b_case(case: Any, glossary: Mapping[str, Any]) -> str | None:
    """返回无效原因；合法时返回 None。不修补（实验方案第 2.2 节第 4 条）。"""
    if not isinstance(case, dict):
        return "用例不是 JSON 对象"
    requirement_ids = {r["id"] for r in glossary["requirements"]}
    variable_ids = {v["id"] for v in glossary["variables"]}
    observation_ids = {o["id"] for o in glossary["observations"]}
    if case.get("requirement") not in requirement_ids:
        return f"需求编号无效：{case.get('requirement')!r}"
    inputs = case.get("inputs")
    if not isinstance(inputs, dict) or not inputs:
        return "inputs 必须是非空对象"
    unknown = sorted(set(inputs) - variable_ids)
    if unknown:
        return f"inputs 含未声明的变量：{', '.join(unknown)}"
    if not all(isinstance(value, str | int | float) for value in inputs.values()):
        return "inputs 的取值必须是标量"
    expected = case.get("expected")
    if not isinstance(expected, dict):
        return "expected 必须是对象"
    kind = expected.get("kind")
    if kind == "reject":
        status = expected.get("http_status")
        if not isinstance(status, int) or not 400 <= status < 500:
            return "拒绝结果的 http_status 必须是 4xx 整数"
        if not isinstance(expected.get("error_code"), str) or not expected["error_code"]:
            return "拒绝结果必须给出 error_code"
        return None
    if kind == "accept":
        assertions = expected.get("assertions")
        if not isinstance(assertions, list) or not assertions:
            return "接受结果必须给出至少一条断言"
        for item in assertions:
            if not isinstance(item, dict) or set(item) != {"target", "op", "expr"}:
                return "断言必须恰好包含 target、op、expr"
            if item["target"] not in observation_ids:
                return f"断言引用了未声明的观察量：{item['target']!r}"
            if item["op"] not in ("eq", "ne", "in"):
                return f"断言运算符无效：{item['op']!r}"
            if not isinstance(item["expr"], str):
                return "断言 expr 必须是字符串"
        return None
    return f"expected.kind 必须是 accept 或 reject：{kind!r}"


def b_case_constraint(case: Mapping[str, Any], snapshot: Mapping[str, Any]) -> str | None:
    """找出 B 组用例对应的字段域，供同一执行器按约束分派。

    只有一个输入变量、且存在以该变量为对象并精化该需求的字段域时才能执行；
    否则返回 None，记为“执行器不支持”，不计入无效用例。
    """
    inputs = case["inputs"]
    if len(inputs) != 1:
        return None
    (variable,) = inputs
    domains = [d for d in snapshot["domains"] if d["variable"] == variable]
    preferred = [d for d in domains if case["requirement"] in d["refines"]]
    chosen = preferred or domains
    return chosen[0]["id"] if len(chosen) == 1 else None


# ---------------------------------------------------------------- 汇总


def verdicts(result: Mapping[str, Any]) -> dict[str, str]:
    """一次运行结果文件中每条用例的有效结论（有更正时取更正后的）。"""
    out: dict[str, str] = {}
    for item in result["executions"]:
        verdict = item.get("corrected_verdict") or item.get("verdict")
        if verdict:
            out[item["case_id"]] = verdict
    for item in result.get("skipped", []):
        out.setdefault(item["case_id"], "SKIPPED")
    return out


def detection_candidates(clean: Mapping[str, str], round_: Mapping[str, str]) -> list[str]:
    """实验方案第 2.4 节：本轮 FAIL 且干净运行 PASS 的用例。

    只是按规则筛出的候选，是否检出由负责人对照真值清单判断。
    """
    return sorted(c for c, v in round_.items() if v == "FAIL" and clean.get(c) == "PASS")


def requirement_coverage(
    executed_requirements: Iterable[Iterable[str]], all_requirements: Iterable[str]
) -> tuple[int, int]:
    covered: set[str] = set()
    for requirements in executed_requirements:
        covered |= set(requirements)
    total = set(all_requirements)
    return len(covered & total), len(total)


def consistency(runs: list[Mapping[str, str]]) -> tuple[int, int]:
    """10 次结论完全相同的用例数 / 用例数（实验方案第 3 节）。"""
    cases = set().union(*(r.keys() for r in runs)) if runs else set()
    same = sum(1 for c in cases if len({r.get(c) for r in runs}) == 1)
    return same, len(cases)


def agreement(first_script: Mapping[str, str], first_adapter: Mapping[str, str]) -> tuple[int, int]:
    """首次成功率的分子与分母：脚本执行器与手写适配层第 1 次结论相同的用例数。"""
    cases = [c for c, v in first_script.items() if v != "SKIPPED"]
    return sum(1 for c in cases if first_adapter.get(c) == first_script[c]), len(cases)
