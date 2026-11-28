"""Compose the approved M1 derivation methods."""

from veriloop.design.ecp_bva import derive_ecp_bva
from veriloop.design.state_transition import derive_state_transitions
from veriloop.model.schema import ConstraintModel, TestCase


def derive(model: ConstraintModel, baseline_id: str) -> list[TestCase]:
    """Derive ECP and BVA cases first, then append ST cases."""
    return derive_ecp_bva(model, baseline_id) + derive_state_transitions(model, baseline_id)
