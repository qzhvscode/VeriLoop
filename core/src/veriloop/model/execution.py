"""SPEC-003 data structures; no decision logic."""

from typing import Any, Literal

from pydantic import BaseModel, Field


class PrepStep(BaseModel):
    name: str
    ok: bool
    detail: str


class PrepFailure(BaseModel):
    step: str
    kind: Literal["environment_error", "precondition_unmet"]
    message: str


class Prep(BaseModel):
    status: Literal["ready", "failed"]
    steps: list[PrepStep] = Field(default_factory=list)
    bindings: dict[str, str] = Field(default_factory=dict)
    failure: PrepFailure | None = None


class Evidence(BaseModel):
    method: str
    path: str
    request: dict[str, Any]
    status_code: int
    response: Any


class Actual(BaseModel):
    transport: Literal["ok", "error", "timeout"]
    http_status: int | None = None
    error_code: str | None = None
    observed: dict[str, str | None] = Field(default_factory=dict)
    evidence: list[Evidence] = Field(default_factory=list)


class Check(BaseModel):
    kind: Literal["http_status", "error_code", "assertion"]
    target: str | None
    op: str
    expected: str
    actual: str | None
    result: Literal["pass", "fail", "unknown"]
    note: str | None


class Verdict(BaseModel):
    verdict: Literal["PASS", "FAIL", "ERROR", "BLOCKED", "INCONCLUSIVE"]
    reason: str
    message: str
    checks: list[Check]


class Execution(BaseModel):
    """Evidence and verdict for a single case, before API persistence."""

    prep: Prep
    actual: Actual | None
    verdict: Verdict | None
