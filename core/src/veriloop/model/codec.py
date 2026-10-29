from __future__ import annotations

import hashlib
import json
from typing import Any

import yaml

from veriloop.model.schema import ConstraintModel


class UniqueKeyLoader(yaml.SafeLoader):
    """拒绝 YAML 中重复键，避免静默覆盖约束。"""


def construct_unique_mapping(loader, node, deep=False):
    loader.flatten_mapping(node)
    mapping = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=deep)
        try:
            hash(key)
        except TypeError as exc:
            raise ValueError("YAML 映射键必须可哈希") from exc
        if key in mapping:
            raise ValueError(f"YAML 键重复：{key}")
        mapping[key] = loader.construct_object(value_node, deep=deep)
    return mapping


UniqueKeyLoader.add_constructor(
    yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, construct_unique_mapping
)


def load_yaml(content: str) -> dict[str, Any]:
    """安全加载 YAML 映射；不构造任意 Python 对象。"""
    result = yaml.load(content, Loader=UniqueKeyLoader)
    if not isinstance(result, dict):
        raise ValueError("模型 YAML 必须是映射")
    return result


def dump_yaml(model: ConstraintModel) -> str:
    return yaml.safe_dump(model.model_dump(mode="json"), allow_unicode=True, sort_keys=True)


def canonical_json(model: ConstraintModel | dict) -> str:
    if not isinstance(model, ConstraintModel):
        model = ConstraintModel.model_validate(model)
    return json.dumps(
        model.model_dump(mode="json"), sort_keys=True, ensure_ascii=False, separators=(",", ":")
    )


def content_hash(model: ConstraintModel | dict) -> str:
    return hashlib.sha256(canonical_json(model).encode("utf-8")).hexdigest()


def baseline_diff(a: dict, b: dict) -> dict[str, list[str]]:
    groups = (
        "requirements",
        "variables",
        "domains",
        "decision_tables",
        "state_machines",
        "outcomes",
        "observations",
    )
    left = {item["id"]: item for group in groups for item in a.get(group, [])}
    right = {item["id"]: item for group in groups for item in b.get(group, [])}

    def content(item):
        return {key: value for key, value in item.items() if key not in ("origin", "review")}

    common = left.keys() & right.keys()
    return {
        "added": sorted(right.keys() - left.keys()),
        "removed": sorted(left.keys() - right.keys()),
        "modified": sorted(k for k in common if content(left[k]) != content(right[k])),
        "review_changed": sorted(
            k
            for k in common
            if content(left[k]) == content(right[k])
            and left[k].get("review") != right[k].get("review")
        ),
    }
