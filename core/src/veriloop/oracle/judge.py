"""SPEC-003 judgment boundary, implemented by the project owner."""

from veriloop.model.execution import Actual, Prep, Verdict
from veriloop.model.schema import ConstraintModel, TestCase


def judge(case: TestCase, model: ConstraintModel, prep: Prep, actual: Actual | None) -> Verdict:
    """Judge one execution; implementation is reserved for the owner."""
    raise NotImplementedError
