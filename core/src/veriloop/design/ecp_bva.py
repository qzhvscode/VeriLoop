import hashlib
import json
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from fractions import Fraction
from itertools import pairwise
from math import ceil, floor
from typing import Literal

from veriloop.model.schema import ConstraintModel, FieldDomain, Interval, TestCase, Variable

NUMERIC = {"int", "decimal", "date", "duration"}


def _number(value: Decimal) -> str:
    if not value:
        return "0"
    result = format(value, "f")
    return result.rstrip("0").rstrip(".") if "." in result else result


@dataclass(frozen=True)
class _Span:
    lower: int | None
    upper: int | None

    @property
    def empty(self) -> bool:
        return self.lower is not None and self.upper is not None and self.lower > self.upper

    def includes(self, point: int) -> bool:
        return (self.lower is None or self.lower <= point) and (
            self.upper is None or point <= self.upper
        )

    def intersects(self, other: "_Span") -> bool:
        return (self.upper is None or other.lower is None or other.lower <= self.upper) and (
            other.upper is None or self.lower is None or self.lower <= other.upper
        )

    def representative(self) -> int:
        if self.lower is None:
            return self.upper if self.upper is not None else 0
        if self.upper is None:
            return self.lower
        return (self.lower + self.upper) // 2


@dataclass(frozen=True)
class _Grid:
    anchor: Decimal
    step: Decimal

    def index(self, endpoint: Decimal) -> Fraction:
        return (Fraction(endpoint) - Fraction(self.anchor)) / Fraction(self.step)

    def value(self, index: int) -> str:
        # Scale to a common decimal exponent so the conversion never rounds.
        exponent = min(self.anchor.as_tuple().exponent, self.step.as_tuple().exponent)
        unit = Fraction(10) ** exponent
        coefficient = int((Fraction(self.anchor) + index * Fraction(self.step)) / unit)
        digits = tuple(int(digit) for digit in str(abs(coefficient)))
        return _number(Decimal((int(coefficient < 0), digits, exponent)))

    def span(self, interval: Interval | None) -> _Span:
        if interval is None:
            return _Span(None, None)
        low = None if interval.lower is None else self.index(interval.lower)
        high = None if interval.upper is None else self.index(interval.upper)
        return _Span(
            None if low is None else ceil(low) if interval.lower_closed else floor(low) + 1,
            None if high is None else floor(high) if interval.upper_closed else ceil(high) - 1,
        )


@dataclass(frozen=True)
class _Class:
    name: str
    valid: bool
    outcome: str
    span: _Span


def _gaps(bounds: _Span, covered: list[_Class]):
    cursor = bounds.lower
    for item in covered:
        span = item.span
        if span.lower is not None:
            gap = _Span(cursor, span.lower - 1)
            if not gap.empty:
                yield gap
        if span.upper is None:
            return
        cursor = span.upper + 1
    tail = _Span(cursor, bounds.upper)
    if not tail.empty:
        yield tail


def _expected(domain: FieldDomain, outcome: str | None, valid: bool) -> str:
    result = outcome or (domain.on_valid if valid else domain.on_invalid)
    if result is None:
        raise ValueError(f"{domain.id} 缺少有效划分的预期结果")
    return result


@dataclass(frozen=True)
class NumericLayout:
    """Discretised partitions of one numeric domain, shared with custom strategies."""

    grid: _Grid
    bounds: _Span
    classes: list[_Class]
    boundaries: list[Decimal]

    def outcome_at(self, point: int) -> str | None:
        return next((item.outcome for item in self.classes if item.span.includes(point)), None)


def numeric_layout(domain: FieldDomain, variable: Variable) -> NumericLayout:
    """Build the class layout used by ECP/BVA; raises ValueError like the derivation."""
    anchor = variable.bounds.lower if variable.bounds else None
    step = Decimal(1) if variable.type == "date" else variable.step
    if step is None or not step.is_finite() or step <= 0:
        raise ValueError(f"{variable.id} 步长无效")
    grid = _Grid(anchor if anchor is not None else Decimal(0), step)
    bounds = grid.span(variable.bounds)
    classes = []
    boundaries = set()
    for part in domain.partitions:
        if part.interval is None:
            raise ValueError(f"{domain.id}/{part.name} 缺少数值区间")
        span = grid.span(part.interval)
        if span.empty:
            if part.valid:
                raise ValueError(f"{domain.id}/{part.name} 有效划分离散化后为空")
            continue
        classes.append(
            _Class(part.name, part.valid, _expected(domain, part.outcome, part.valid), span)
        )
        if part.valid:
            boundaries.update(
                v for v in (part.interval.lower, part.interval.upper) if v is not None
            )
    classes.sort(key=lambda item: (item.span.lower is not None, item.span.lower))
    for first, second in pairwise(classes):
        if first.span.intersects(second.span):
            raise ValueError(f"{domain.id} 划分重叠：{first.name}、{second.name}")

    valid = [item.span for item in classes if item.valid]
    gap_count = 0
    for gap in list(_gaps(bounds, classes)):
        if not valid or (
            gap.upper is not None and valid[0].lower is not None and gap.upper < valid[0].lower
        ):
            name = "invalid_below"
        elif gap.lower is not None and valid[-1].upper is not None and gap.lower > valid[-1].upper:
            name = "invalid_above"
        else:
            gap_count += 1
            name = f"invalid_gap_{gap_count}"
        classes.append(_Class(name, False, domain.on_invalid, gap))
    classes.sort(key=lambda item: (item.span.lower is not None, item.span.lower))
    return NumericLayout(grid, bounds, classes, sorted(boundaries))


def _numeric(domain: FieldDomain, variable: Variable):
    layout = numeric_layout(domain, variable)
    grid, bounds, classes = layout.grid, layout.bounds, layout.classes
    for item in classes:
        yield (
            "ECP",
            grid.value(item.span.representative()),
            {"class": item.name, "valid": item.valid},
            item.outcome,
        )

    sources = defaultdict(list)
    for boundary in layout.boundaries:
        index = grid.index(boundary)
        candidates = [(-1, ceil(index) - 1), (1, floor(index) + 1)]
        if index.denominator == 1:
            candidates.insert(1, (0, int(index)))
        for offset, point in candidates:
            if bounds.includes(point):
                sources[point].append({"boundary": _number(boundary), "offset": offset})
    for point, origins in sorted(sources.items()):
        value = grid.value(point)
        outcome = next(item.outcome for item in classes if item.span.includes(point))
        yield "BVA", value, {"value": value, "sources": origins}, outcome


def _members(domain: FieldDomain, variable: Variable):
    covered = set()
    for part in domain.partitions:
        if not part.members:
            raise ValueError(f"{domain.id}/{part.name} 缺少成员")
        covered.update(part.members)
        yield (
            "ECP",
            part.members[0],
            {"class": part.name, "valid": part.valid},
            _expected(domain, part.outcome, part.valid),
        )
    values = variable.values or (["false", "true"] if variable.type == "bool" else [])
    rest = next((value for value in values if value not in covered), None)
    if rest is not None:
        yield "ECP", rest, {"class": "invalid_rest", "valid": False}, domain.on_invalid


def derive_ecp_bva(model: ConstraintModel, baseline_id: str) -> list[TestCase]:
    """Derive deterministic single-field cases from a frozen baseline snapshot."""
    variables = {variable.id: variable for variable in model.variables}
    result = []
    for domain in sorted(model.domains, key=lambda item: item.id):
        variable = variables[domain.variable]
        entries = (
            _numeric(domain, variable) if variable.type in NUMERIC else _members(domain, variable)
        )
        counters: dict[Literal["ECP", "BVA"], int] = defaultdict(int)
        for method, value, derivation, outcome in entries:
            counters[method] += 1
            identity = {"constraint": domain.id, "method": method, "derivation": derivation}
            canonical = json.dumps(
                identity, ensure_ascii=False, sort_keys=True, separators=(",", ":")
            )
            result.append(
                TestCase(
                    id=f"TC-{domain.id}-{method}-{counters[method]:02d}",
                    method=method,
                    constraint=domain.id,
                    requirements=domain.refines,
                    derivation=derivation,
                    derivation_key=hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12],
                    inputs={variable.id: value},
                    preconditions=[],
                    expected=outcome,
                    baseline=baseline_id,
                )
            )
    return result
