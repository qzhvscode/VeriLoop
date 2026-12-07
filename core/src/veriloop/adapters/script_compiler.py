"""SPEC-009 第 3、6、8 节：调用大模型把一条用例编译成接口脚本。

本模块不含网络代码。`LLMPort` 的 HTTP 实现位于 `veriloop_api.llm`（ADR-006）。
提示词中**不提供**用例的 `expected`、模型的预期结果与断言、故障开关和任何密钥。
"""

from __future__ import annotations

import hashlib
import json
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal, Protocol

from pydantic import ValidationError

from veriloop.execution.script import FixtureValue
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.script import CompiledScript

PROMPT_FILE = Path(__file__).with_name("prompts") / "compile_script.md"


@dataclass(frozen=True)
class LLMReply:
    """大模型的一次回复。服务没有返回 token 数时为 None，不估算（SPEC-009 第 6 节）。"""

    text: str
    input_tokens: int | None
    output_tokens: int | None


class LLMUnavailable(Exception):
    """未配置密钥、网络不可用或服务返回错误。说明文字不得包含密钥和服务原始响应。"""


class LLMPort(Protocol):
    """兼容 OpenAI 协议的大模型端口（ADR-006）。"""

    provider: str
    model: str

    def complete(self, system: str, user: str, *, temperature: float) -> LLMReply: ...


def prompt_version() -> str:
    """提示词版本：文件名 + 内容 SHA-256 前 8 位（SPEC-009 第 3 节）。"""
    digest = hashlib.sha256(PROMPT_FILE.read_bytes()).hexdigest()[:8]
    return f"{PROMPT_FILE.name}@{digest}"


def build_prompt(
    case: TestCase,
    model: ConstraintModel,
    *,
    interface: str,
    fixtures: Mapping[str, FixtureValue],
) -> tuple[str, str]:
    """返回（系统提示词, 用户提示词）。只包含 SPEC-009 第 3 节允许的字段。"""
    system = PROMPT_FILE.read_text(encoding="utf-8")
    payload = {
        "用例": {
            "id": case.id,
            "method": case.method,
            "constraint": case.constraint,
            "inputs": case.inputs,
            "preconditions": case.preconditions,
            "derivation": case.derivation,
        },
        "观察量词表": [{"id": o.id, "definition": o.definition} for o in model.observations],
        "可引用的夹具": {name: item.meaning for name, item in fixtures.items()},
    }
    user = (
        f"{interface}\n\n以下是待编译的用例和可用信息：\n"
        f"{json.dumps(payload, ensure_ascii=False, indent=2)}\n"
    )
    return system, user


@dataclass(frozen=True)
class CompileOutcome:
    """一次编译的结果与编译记录字段。`script` 只在 `result == "ok"` 时非空。"""

    result: Literal["ok", "invalid_output", "service_error"]
    script: CompiledScript | None
    detail: str
    provider: str | None
    model: str | None
    prompt_version: str
    temperature: float
    input_tokens: int | None
    output_tokens: int | None
    started_at: str
    duration_ms: int


def compile_case(
    case: TestCase,
    model: ConstraintModel,
    llm: LLMPort | None,
    *,
    interface: str,
    fixtures: Mapping[str, FixtureValue],
    temperature: float = 0.0,
    clock: Callable[[], float] = time.monotonic,
) -> CompileOutcome:
    """编译一条用例。

    服务不可用记 `service_error`；输出不是合法脚本记 `invalid_output`，不做修补。
    """
    started_at = datetime.now(UTC).isoformat()
    begin = clock()
    version = prompt_version()

    def outcome(result, script, detail, reply: LLMReply | None) -> CompileOutcome:
        return CompileOutcome(
            result=result,
            script=script,
            detail=detail,
            provider=llm.provider if llm else None,
            model=llm.model if llm else None,
            prompt_version=version,
            temperature=temperature,
            input_tokens=reply.input_tokens if reply else None,
            output_tokens=reply.output_tokens if reply else None,
            started_at=started_at,
            duration_ms=max(0, int((clock() - begin) * 1000)),
        )

    if llm is None:
        return outcome("service_error", None, "大模型服务不可用，可改用手写适配层", None)
    system, user = build_prompt(case, model, interface=interface, fixtures=fixtures)
    try:
        reply = llm.complete(system, user, temperature=temperature)
    except LLMUnavailable:
        return outcome("service_error", None, "大模型服务不可用，可改用手写适配层", None)
    try:
        script = CompiledScript.model_validate_json(reply.text)
    except ValidationError as exc:
        problems = "；".join(
            f"{'.'.join(str(p) for p in error['loc']) or '$'}：{error['msg']}"
            for error in exc.errors()[:5]
        )
        return outcome("invalid_output", None, f"输出不是合法的脚本 JSON：{problems}", reply)
    return outcome("ok", script, "编译完成", reply)
