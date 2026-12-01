"""Compose the approved M1 derivation methods."""

from veriloop.design.decision_table import derive_decision_tables
from veriloop.design.ecp_bva import derive_ecp_bva
from veriloop.design.state_transition import derive_state_transitions
from veriloop.model.schema import ConstraintModel, TestCase


def derive(model: ConstraintModel, baseline_id: str) -> list[TestCase]:
    """Derive ECP/BVA cases, then append ST and DT cases in that order."""
    return (
        derive_ecp_bva(model, baseline_id)
        + derive_state_transitions(model, baseline_id)
        + derive_decision_tables(model, baseline_id)
    )
