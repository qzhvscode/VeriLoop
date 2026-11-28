from unittest.mock import Mock

from veriloop.execution import Executor, PrepProblem
from veriloop.model.execution import Actual, PrepStep, Verdict
from veriloop.model.schema import ConstraintModel
from veriloop.model.schema import TestCase as Case


def _case():
    return Case(
        id="TC-1",
        method="ECP",
        constraint="dom.example",
        requirements=[],
        derivation={},
        derivation_key="test",
        inputs={},
        preconditions=[],
        expected="out.example",
        baseline="B1",
    )


def _model():
    return ConstraintModel(
        requirements=[],
        variables=[],
        domains=[],
        decision_tables=[],
        state_machines=[],
        outcomes=[],
        observations=[],
    )


def test_executor_passes_prepared_fixture_and_actual_result_to_injected_judge():
    model, case = _model(), _case()
    target = Mock()
    target.prepare.return_value = object()
    target.observe.return_value = Actual(transport="ok", http_status=201)
    judge = Mock(return_value=Verdict(verdict="PASS", reason="TEST", message="ok", checks=[]))

    result = Executor(model, target, judge).run(case)

    target.prepare.assert_called_once_with(case, result.prep)
    target.observe.assert_called_once_with(case, target.prepare.return_value, result.prep)
    judge.assert_called_once_with(case, model, result.prep, result.actual)
    assert result.prep.status == "ready"
    assert result.actual.http_status == 201
    assert result.verdict.verdict == "PASS"


def test_executor_records_failed_preparation_and_handles_unimplemented_judge():
    model, case = _model(), _case()
    target = Mock()

    def prepare(_case, prep):
        prep.steps.append(PrepStep(name="fixture", ok=True, detail="HTTP 200"))
        raise PrepProblem("fixture", "precondition_unmet", "price mismatch")

    target.prepare.side_effect = prepare
    judge = Mock(side_effect=NotImplementedError)

    result = Executor(model, target, judge).run(case)

    target.observe.assert_not_called()
    judge.assert_called_once_with(case, model, result.prep, None)
    assert result.prep.status == "failed"
    assert result.prep.steps == [PrepStep(name="fixture", ok=False, detail="price mismatch")]
    assert result.prep.failure.kind == "precondition_unmet"
    assert result.actual is None and result.verdict is None
