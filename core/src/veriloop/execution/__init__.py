"""Deterministic execution port and orchestration (ADR-004)."""

from collections.abc import Callable
from typing import Literal, Protocol

from veriloop.model.execution import Actual, Execution, Prep, PrepFailure, PrepStep, Verdict
from veriloop.model.schema import ConstraintModel, TestCase

type FailureKind = Literal["environment_error", "precondition_unmet"]
type Judge = Callable[[TestCase, ConstraintModel, Prep, Actual | None], Verdict | None]


class PrepProblem(Exception):
    """The target could not prepare a case safely."""

    def __init__(self, step: str, kind: FailureKind, message: str):
        self.step, self.kind, self.message = step, kind, message
        super().__init__(message)


class ExecutionTarget[FixtureT](Protocol):
    """Target operations supplied by an adapter."""

    def prepare(self, case: TestCase, prep: Prep) -> FixtureT: ...

    def observe(self, case: TestCase, fixture: FixtureT, prep: Prep) -> Actual: ...


class Executor[FixtureT]:
    """Prepare and run one case against an injected target and baseline oracle."""

    def __init__(self, model: ConstraintModel, target: ExecutionTarget[FixtureT], judge: Judge):
        self._model = model
        self._target = target
        self._judge = judge

    def run(self, case: TestCase) -> Execution:
        """Return preparation, actual evidence and the optional verdict for one case.

        A preparation failure yields no actual result. Unexpected errors propagate
        so the caller can mark its test run as aborted.
        """
        prep = Prep(status="ready")
        actual = None
        try:
            fixture = self._target.prepare(case, prep)
            actual = self._target.observe(case, fixture, prep)
        except PrepProblem as exc:
            prep.status = "failed"
            prep.failure = PrepFailure(step=exc.step, kind=exc.kind, message=exc.message)
            if prep.steps and prep.steps[-1].name == exc.step:
                prep.steps[-1].ok = False
                prep.steps[-1].detail = exc.message
            else:
                prep.steps.append(PrepStep(name=exc.step, ok=False, detail=exc.message))
        try:
            verdict = self._judge(case, self._model, prep, actual)
        except NotImplementedError:
            verdict = None
        if verdict is not None:
            verdict = Verdict.model_validate(verdict)
        return Execution(prep=prep, actual=actual, verdict=verdict)
