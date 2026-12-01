"""Deterministic baseline change impact analysis (SPEC-007)."""

from collections import defaultdict, deque

from veriloop.model.codec import baseline_diff
from veriloop.model.expression import referenced_variables
from veriloop.model.schema import ConstraintModel, TestCase
from veriloop.model.trace import ChangedItem, ChangeGroup, ImpactResult, SuspiciousCase, TraceGraph
from veriloop.trace._graph import validated_nodes

GROUPS: tuple[tuple[ChangeGroup, str], ...] = (
    ("requirement", "requirements"),
    ("variable", "variables"),
    ("domain", "domains"),
    ("decision_table", "decision_tables"),
    ("state_machine", "state_machines"),
    ("outcome", "outcomes"),
    ("observation", "observations"),
)


def _changes(old: dict, new: dict, diff: dict[str, list[str]]) -> list[ChangedItem]:
    removed, added, modified = (set(diff[key]) for key in ("removed", "added", "modified"))
    changes = []
    for group, field in GROUPS:
        identifiers = {item["id"] for item in old[field]} & removed
        identifiers.update({item["id"] for item in new[field]} & (added | modified))
        for identifier in sorted(identifiers):
            change = (
                "removed"
                if identifier in removed
                else "added"
                if identifier in added
                else "modified"
            )
            changes.append(ChangedItem(id=identifier, group=group, change=change))
    return changes


def _dependency_edges(model: ConstraintModel, cases: list[TestCase]) -> dict[str, set[str]]:
    edges: dict[str, set[str]] = defaultdict(set)
    for domain in model.domains:
        edges[domain.variable].add(domain.id)
    for outcome in model.outcomes:
        for assertion in outcome.assertions:
            edges[assertion.target].add(outcome.id)
            for variable in referenced_variables(assertion.expr):
                edges[variable].add(outcome.id)
    for case in cases:
        edges[case.expected].add(case.id)
    return edges


def _walk(
    roots: list[str],
    graph: TraceGraph,
    dependencies: dict[str, set[str]],
    max_depth: int | None,
) -> tuple[dict[str, str | None], bool]:
    trace: dict[str, set[str]] = defaultdict(set)
    for edge in graph.edges:
        trace[edge.source].add(edge.target)
    parents: dict[str, str | None] = dict.fromkeys(roots)
    pending = deque((root, 0, True) for root in roots)
    truncated = False
    while pending:
        identifier, depth, active = pending.popleft()
        dep_targets = dependencies[identifier] if active else set()
        for target in sorted(trace[identifier] | dep_targets):
            if target in parents:
                continue
            if max_depth is not None and depth >= max_depth:
                truncated = True
                continue
            parents[target] = identifier
            pending.append((target, depth + 1, target in dep_targets))
    return parents, truncated


def _path(identifier: str, parents: dict[str, str | None]) -> list[str]:
    path = [identifier]
    while (parent := parents[identifier]) is not None:
        path.append(parent)
        identifier = parent
    return path[::-1]


def analyze_impact(
    old: ConstraintModel,
    new: ConstraintModel,
    old_graph: TraceGraph,
    old_cases: list[TestCase],
    new_cases: list[TestCase],
    max_depth: int | None = None,
) -> ImpactResult:
    """Compare snapshots and return affected paths and ordered regression candidates.

    Invalid trace graphs, inconsistent case baseline IDs, and negative depth raise ValueError.
    An empty new case list does not carry a baseline ID, so the caller supplies that ID.
    """
    if max_depth is not None and max_depth < 0:
        raise ValueError("max_depth 不能为负数")
    if any(case.baseline != old_graph.baseline for case in old_cases):
        raise ValueError("旧用例与追溯图的基线不一致")
    to_baseline = new_cases[0].baseline if new_cases else ""
    if any(case.baseline != to_baseline for case in new_cases):
        raise ValueError("新用例的基线不一致")
    kinds = validated_nodes(old_graph)
    old_data, new_data = old.model_dump(mode="json"), new.model_dump(mode="json")
    diff = baseline_diff(old_data, new_data)
    changes = _changes(old_data, new_data, diff)
    if not changes:
        return ImpactResult(
            from_baseline=old_graph.baseline,
            to_baseline=to_baseline,
            identical=True,
            changes=[],
            review_changed=diff["review_changed"],
            constraints=[],
            suspicious_cases=[],
            defects=[],
            regression_case_ids=[],
            truncated=False,
        )

    roots = sorted(change.id for change in changes if change.change != "added")
    parents, truncated = _walk(roots, old_graph, _dependency_edges(old, old_cases), max_depth)
    reached = sorted(parents)
    by_id = {case.id: case.derivation_key for case in old_cases}
    new_keys = {case.derivation_key for case in new_cases}
    affected_keys = set()
    suspicious_cases = []
    for identifier in reached:
        if kinds.get(identifier) != "test_case":
            continue
        key = by_id.get(identifier)
        affected = key is not None and key in new_keys
        if affected:
            affected_keys.add(key)
        suspicious_cases.append(
            SuspiciousCase(
                id=identifier,
                status="affected" if affected else "obsolete",
                path=_path(identifier, parents),
            )
        )
    old_keys = set(by_id.values())
    regression = (
        [
            case.id
            for case in new_cases
            if case.derivation_key not in old_keys or case.derivation_key in affected_keys
        ]
        if old_cases
        else []
    )
    return ImpactResult(
        from_baseline=old_graph.baseline,
        to_baseline=to_baseline,
        identical=False,
        changes=changes,
        review_changed=diff["review_changed"],
        constraints=[node for node in reached if kinds.get(node) == "constraint"],
        suspicious_cases=suspicious_cases,
        defects=[node for node in reached if kinds.get(node) == "defect"],
        regression_case_ids=regression,
        truncated=truncated,
    )
