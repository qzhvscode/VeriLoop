from hashlib import sha256
from pathlib import Path

import pytest

from veriloop.design.decision_table import derive_decision_tables
from veriloop.design.derive import derive
from veriloop.design.ecp_bva import derive_ecp_bva
from veriloop.design.state_transition import derive_state_transitions
from veriloop.model.codec import load_yaml
from veriloop.model.schema import ConstraintModel

ROOT = Path(__file__).parent / "trainlab"


@pytest.fixture
def model():
    return ConstraintModel.model_validate(
        load_yaml((ROOT / "model.yaml").read_text(encoding="utf8"))
    )


def test_order_and_refund_transition_golden_cases(model):
    golden = load_yaml((ROOT / "expected_st.yaml").read_text(encoding="utf8"))["machines"]
    cases = derive_state_transitions(model, "TL-B1")
    for machine_id, expected in golden.items():
        actual = [case for case in cases if case.constraint == machine_id]
        assert len(actual) == len(expected)
        for index, (case, row) in enumerate(zip(actual, expected, strict=True), 1):
            origin = {"state": row["state"], "event": row["event"]}
            if "transition" in row:
                origin.update(kind="transition", transition=row["transition"])
            else:
                origin["kind"] = "illegal_event"
                if "refines" in row:
                    origin["refines"] = row["refines"]
            assert case.derivation == origin
            assert case.expected == row["expected"]
            assert case.id == f"TC-{machine_id}-ST-{index:02d}"
            assert case.preconditions == [f"{machine_id}: {row['state']}"]
    canonical = (
        '{"constraint":"sm.order","derivation":{"event":"用户取消","kind":"illegal_event",'
        '"refines":["REQ-PAY-06"],"state":"已支付"},"method":"ST"}'
    )
    override = next(case for case in cases if case.id == "TC-sm.order-ST-07")
    assert override.derivation_key == sha256(canonical.encode("utf8")).hexdigest()[:12]


def test_all_trainlab_state_event_pairs_and_composed_order(model):
    cases = derive_state_transitions(model, "TL-B1")
    assert len(cases) == len({case.id for case in cases}) == 39
    assert cases == derive_state_transitions(model, "TL-B1")
    assert [case.constraint for case in cases] == sorted(case.constraint for case in cases)
    outcomes = {outcome.id for outcome in model.outcomes}
    for machine in model.state_machines:
        rows = [case for case in cases if case.constraint == machine.id]
        assert len(rows) == len(machine.states) * len(machine.events)
        assert sum(case.derivation["kind"] == "transition" for case in rows) == len(
            machine.transitions
        )
        assert {(c.derivation["state"], c.derivation["event"]) for c in rows} == {
            (state.name, event) for state in machine.states for event in machine.events
        }
        assert all(
            case.method == "ST"
            and case.requirements == machine.refines
            and not case.inputs
            and case.expected in outcomes
            and case.baseline == "TL-B1"
            for case in rows
        )
    ecp_bva = derive_ecp_bva(model, "TL-B1")
    assert len(ecp_bva) == 79
    assert derive(model, "TL-B1") == ecp_bva + cases + derive_decision_tables(model, "TL-B1")
