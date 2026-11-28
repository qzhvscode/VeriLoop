"""Derive state-transition test cases from a frozen snapshot (SPEC-005)."""

import hashlib
import json
from collections.abc import Iterator
from typing import Any

from veriloop.model.schema import ConstraintModel, StateMachine, TestCase


def _entries(machine: StateMachine) -> Iterator[tuple[str, str, dict[str, Any]]]:
    defined = set()
    for transition in machine.transitions:
        defined.add((transition.source, transition.event))
        yield (
            transition.source,
            transition.outcome,
            {
                "kind": "transition",
                "transition": transition.id,
                "state": transition.source,
                "event": transition.event,
            },
        )

    overrides = {(item.state, item.event): item for item in machine.illegal_events}
    for state in machine.states:
        for event in machine.events:
            pair = state.name, event
            if pair in defined:
                continue
            derivation = {"kind": "illegal_event", "state": state.name, "event": event}
            override = overrides.get(pair)
            outcome = machine.illegal_event_outcome
            if override is not None:
                outcome = override.outcome
                derivation["refines"] = list(override.refines)
            yield state.name, outcome, derivation


def derive_state_transitions(model: ConstraintModel, baseline_id: str) -> list[TestCase]:
    """Emit one case per declared transition and per undefined state-event pair."""
    cases = []
    for machine in sorted(model.state_machines, key=lambda item: item.id):
        for index, (state, outcome, derivation) in enumerate(_entries(machine), 1):
            canonical = json.dumps(
                {"constraint": machine.id, "method": "ST", "derivation": derivation},
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            )
            cases.append(
                TestCase(
                    id=f"TC-{machine.id}-ST-{index:02d}",
                    method="ST",
                    constraint=machine.id,
                    requirements=list(machine.refines),
                    derivation=derivation,
                    derivation_key=hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12],
                    inputs={},
                    preconditions=[f"{machine.id}: {state}"],
                    expected=outcome,
                    baseline=baseline_id,
                )
            )
    return cases
