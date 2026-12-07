"""SPEC-009 第 2 节：AI 编译的接口脚本格式。只有数据结构，不含执行或判定逻辑。"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import ConfigDict, Field

from veriloop.model.schema import StrictModel

type HttpMethod = Literal["GET", "POST", "PUT", "PATCH", "DELETE"]


class _AliasModel(StrictModel):
    """允许用 JSON 中的保留字（`json`、`from`）作字段名。"""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class ScriptStep(_AliasModel):
    """一次 HTTP 请求。`path` 只写相对路径，可以含 `{{...}}` 占位符（SPEC-009 第 2.1 节）。"""

    name: str = Field(min_length=1)
    method: HttpMethod
    path: str = Field(min_length=1)
    params: dict[str, Any] | None = None
    body: dict[str, Any] | None = Field(default=None, alias="json")
    save: dict[str, str] = Field(default_factory=dict)


class ObservationSource(_AliasModel):
    """从被测请求（`request`）或某个 `before`、`after` 步骤的响应中按 JSON 指针取值。"""

    source: str = Field(min_length=1, alias="from")
    pointer: str


class DirectObservation(ObservationSource):
    target: str = Field(min_length=1)


class DiffObservation(_AliasModel):
    target: str = Field(min_length=1)
    diff: tuple[ObservationSource, ObservationSource]


class CountObservation(_AliasModel):
    target: str = Field(min_length=1)
    count: ObservationSource


type ScriptObservation = DirectObservation | DiffObservation | CountObservation


class CompiledScript(StrictModel):
    """大模型输出、经人工审查后可执行的接口脚本。脚本中没有断言（ADR-004）。"""

    case_id: str = Field(min_length=1)
    setup: list[ScriptStep]
    request: ScriptStep
    before: list[ScriptStep] = Field(default_factory=list)
    after: list[ScriptStep] = Field(default_factory=list)
    observe: list[ScriptObservation]

    def steps(self) -> list[tuple[str, ScriptStep]]:
        """按执行顺序返回（阶段, 步骤）：setup → before → request → after。"""
        return [
            *(("setup", step) for step in self.setup),
            *(("before", step) for step in self.before),
            ("request", self.request),
            *(("after", step) for step in self.after),
        ]

    def dump(self) -> dict[str, Any]:
        """按 SPEC-009 的字段名（`json`、`from`）输出。"""
        return self.model_dump(mode="json", by_alias=True, exclude_none=True)


class ScriptIssue(StrictModel):
    """一条静态检查问题（SPEC-009 第 4 节）。"""

    rule: Literal["S1", "S2", "S3", "S4", "S5", "S6", "S7"]
    path: str
    message: str
