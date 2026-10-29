from __future__ import annotations

from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Origin(StrictModel):
    kind: Literal["manual", "llm"]
    model: str | None = None
    prompt_version: str | None = None
    generated_at: str | None = None


class Review(StrictModel):
    status: Literal["draft", "approved", "rejected", "needs_change"]
    reviewer: str | None = None
    at: str | None = None
    comment: str | None = None


class Requirement(StrictModel):
    id: str
    text: str


class Item(StrictModel):
    id: str
    refines: list[str]
    origin: Origin
    review: Review
    excerpt: str


class Interval(StrictModel):
    lower: Decimal | None
    lower_closed: bool
    upper: Decimal | None
    upper_closed: bool


class Variable(Item):
    type: Literal["int", "decimal", "date", "duration", "enum", "string", "bool"]
    unit: str = ""
    step: Decimal | None = None
    bounds: Interval | None = None
    values: list[str] = Field(default_factory=list)
    definition: str
    control: Literal["input", "clock", "fixture", "observed"]


class Partition(StrictModel):
    name: str
    valid: bool
    interval: Interval | None = None
    members: list[str] = Field(default_factory=list)
    outcome: str | None = None


class FieldDomain(Item):
    variable: str
    partitions: list[Partition]
    on_invalid: str
    on_valid: str | None = None


class Condition(StrictModel):
    id: str
    text: str
    values: list[str]


class Action(StrictModel):
    id: str
    text: str
    outcome: str


class Rule(StrictModel):
    id: str
    when: dict[str, str | list[str]]
    then: list[str]


class DecisionTable(Item):
    conditions: list[Condition]
    actions: list[Action]
    rules: list[Rule]
    infeasible: list[dict[str, str | list[str]]] = Field(default_factory=list)


class State(StrictModel):
    name: str
    initial: bool = False
    final: bool = False
    observable: bool = True


class Transition(StrictModel):
    id: str
    source: str
    event: str
    guard: str
    target: str
    outcome: str


class IllegalEvent(StrictModel):
    state: str
    event: str
    outcome: str
    refines: list[str]


class StateMachine(Item):
    entity: str
    states: list[State]
    events: list[str]
    transitions: list[Transition]
    illegal_event_outcome: str
    illegal_events: list[IllegalEvent] = Field(default_factory=list)


class Observation(StrictModel):
    id: str
    type: Literal["int", "decimal", "date", "duration", "enum", "string", "bool"]
    definition: str


class Assertion(StrictModel):
    target: str
    op: Literal["eq", "ne", "in"]
    expr: str


class Outcome(StrictModel):
    id: str
    kind: Literal["accept", "reject"]
    error_code: str | None = None
    http_status: int | None = None
    assertions: list[Assertion] = Field(default_factory=list)


class ConstraintModel(StrictModel):
    requirements: list[Requirement]
    variables: list[Variable]
    domains: list[FieldDomain]
    decision_tables: list[DecisionTable]
    state_machines: list[StateMachine]
    outcomes: list[Outcome]
    observations: list[Observation]


class Baseline(StrictModel):
    id: str
    parent: str | None = None
    created_at: str
    approved_by: str
    change_request: str | None = None
    content_hash: str
    snapshot: dict[str, Any]


class ChangeRequest(StrictModel):
    id: str
    problem: str
    change: str
    affected: list[str]
    from_baseline: str
    to_baseline: str


class ReviewRecord(StrictModel):
    item_id: str
    decision: Literal["approved", "rejected", "needs_change"]
    reviewer: str
    at: str
    comment: str


class TestCase(StrictModel):
    __test__ = False
    id: str
    method: Literal["ECP", "BVA", "DT", "ST"]
    constraint: str
    requirements: list[str]
    derivation: dict[str, Any]
    derivation_key: str
    inputs: dict[str, str]
    preconditions: list[str]
    expected: str
    baseline: str
