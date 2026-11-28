from decimal import Decimal
from pathlib import Path

import pytest

from veriloop.design.ecp_bva import derive_ecp_bva
from veriloop.model.codec import load_yaml
from veriloop.model.schema import ConstraintModel

ROOT = Path(__file__).parent / "trainlab"


def load(name):
    return load_yaml((ROOT / name).read_text(encoding="utf-8"))


@pytest.fixture
def model():
    return ConstraintModel.model_validate(load("model.yaml"))


def test_trainlab_matches_reviewed_golden(model):
    cases = derive_ecp_bva(model, "TL-B1")
    for domain, golden in load("expected_ecp_bva.yaml")["fields"].items():
        rows = [row for row in cases if row.constraint == domain]
        assert [
            (row.derivation["class"], next(iter(row.inputs.values())), row.expected)
            for row in rows
            if row.method == "ECP"
        ] == [
            (item["class"], str(item["example"]), item["expected"])
            for item in golden["equivalence_classes"]
        ]
        assert [(row.derivation["value"], row.expected) for row in rows if row.method == "BVA"] == [
            (str(item["value"]), item["expected"]) for item in golden["boundary_cases"]
        ]


def test_all_trainlab_domains_are_deterministic_and_complete(model):
    cases = derive_ecp_bva(model, "TL-B1")
    assert len(model.domains) == 15
    assert cases == derive_ecp_bva(model, "TL-B1")
    assert [case.constraint for case in cases] == sorted(case.constraint for case in cases)
    assert len({case.id for case in cases}) == len(cases)
    outcomes = {outcome.id for outcome in model.outcomes}
    assert all(case.expected in outcomes and len(case.inputs) == 1 for case in cases)
    for domain in model.domains:
        assert [case.requirements for case in cases if case.constraint == domain.id] == [
            domain.refines for case in cases if case.constraint == domain.id
        ]
        assert sorted(part.name for part in domain.partitions if part.valid) == sorted(
            case.derivation["class"]
            for case in cases
            if case.constraint == domain.id and case.method == "ECP" and case.derivation["valid"]
        )


def test_grid_uses_off_grid_endpoint_and_preserves_both_sources(model):
    document = model.model_dump()
    domain = next(d for d in document["domains"] if d["id"] == "dom.payment_amount_diff")
    document["domains"] = [domain]
    domain["partitions"][0]["interval"].update(lower="0.001", upper="0.015")
    cases = derive_ecp_bva(ConstraintModel.model_validate(document), "TL-B1")
    boundary = {
        case.derivation["value"]: case.derivation["sources"]
        for case in cases
        if case.method == "BVA"
    }
    assert list(boundary) == ["0", "0.01", "0.02"]
    assert boundary["0.01"] == [
        {"boundary": "0.001", "offset": 1},
        {"boundary": "0.015", "offset": -1},
    ]


def test_rejects_ambiguous_numeric_partitions(model):
    document = model.model_dump()
    domain = next(d for d in document["domains"] if d["id"] == "dom.passenger_count")
    document["domains"] = [domain]
    domain["partitions"].append({**domain["partitions"][0], "name": "overlap", "valid": False})
    with pytest.raises(ValueError, match=r"dom\.passenger_count.*valid.*overlap"):
        derive_ecp_bva(ConstraintModel.model_validate(document), "TL-B1")


def test_empty_valid_partition_raises_and_empty_invalid_partition_is_ignored(model):
    original = derive_ecp_bva(model, "TL-B1")
    domain = next(domain for domain in model.domains if domain.id == "dom.passenger_count")
    empty = domain.partitions[0].model_copy(
        update={
            "name": "off_grid",
            "valid": False,
            "interval": domain.partitions[0].interval.model_copy(
                update={"lower": Decimal("1.1"), "upper": Decimal("1.9")}
            ),
        }
    )
    domain.partitions.append(empty)
    assert derive_ecp_bva(model, "TL-B1") == original
    empty.valid = True
    with pytest.raises(ValueError, match=r"dom\.passenger_count/off_grid.*离散化后为空"):
        derive_ecp_bva(model, "TL-B1")
