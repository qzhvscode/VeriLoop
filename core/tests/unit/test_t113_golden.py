from pathlib import Path

import yaml


def test_t113_golden_cases_cover_declared_boundaries_and_reference_outcomes():
    root = Path("core/tests/golden/trainlab")
    golden = yaml.safe_load((root / "expected_ecp_bva.yaml").read_text(encoding="utf-8"))
    model = yaml.safe_load((root / "model.yaml").read_text(encoding="utf-8"))
    outcomes = {outcome["id"] for outcome in model["outcomes"]}
    fields = golden["fields"]
    assert set(fields) == {"dom.passenger_count", "dom.refund_lead"}
    assert [
        (c["class"], c["example"]) for c in fields["dom.refund_lead"]["equivalence_classes"]
    ] == [
        ("invalid_below", 0),
        ("lt24h", 720),
        ("24to48h", 2159),
        ("48to192h", 7199),
        ("ge192h", 11520),
    ]
    assert [case["value"] for case in fields["dom.passenger_count"]["boundary_cases"]] == [
        0,
        1,
        2,
        4,
        5,
        6,
    ]
    assert [case["value"] for case in fields["dom.refund_lead"]["boundary_cases"]] == [
        -1,
        0,
        1,
        1439,
        1440,
        1441,
        2879,
        2880,
        2881,
        11519,
        11520,
        11521,
    ]
    for field in fields.values():
        for group in ("equivalence_classes", "boundary_cases"):
            assert all(case["expected"] in outcomes for case in field[group])
