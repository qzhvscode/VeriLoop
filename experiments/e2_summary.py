"""E2 指标计算（实验方案第 3 节“指标”）。

用法：
    uv run python experiments/e2_summary.py --date 2026-12-08

读取 `<日期>-compile.json` 和 `<日期>-<执行器>-<次序>.json`，再查询各脚本当前的审查状态，
输出 Markdown 到标准输出。
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import vlexp


def compile_stats(records: list[dict], approved_ids: set[str]) -> dict[str, int]:
    """编译成功率的分子：通过静态检查且被批准的脚本数；分母：编译的用例数。"""
    stats = {"compiled": len(records), "ok": 0, "invalid_output": 0, "service_error": 0}
    stats.update({"check_passed": 0, "approved": 0, "input_tokens": 0, "output_tokens": 0})
    for record in records:
        body = record["body"]
        compilation = body.get("compilation", {})
        stats[compilation.get("result", "service_error")] += 1
        stats["input_tokens"] += compilation.get("input_tokens") or 0
        stats["output_tokens"] += compilation.get("output_tokens") or 0
        if record["status_code"] == 201 and not body["check_issues"]:
            stats["check_passed"] += 1
            if body["id"] in approved_ids:
                stats["approved"] += 1
    return stats


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--date", required=True)
    parser.add_argument("--dir", type=Path, default=vlexp.RESULTS / "E2")
    args = parser.parse_args()

    compile_data = vlexp.load(args.dir / f"{args.date}-compile.json")
    script_ids = [r["body"]["id"] for r in compile_data["records"] if r["status_code"] == 201]
    with vlexp.guarded_client(vlexp.api_url()) as api:
        approved = {
            sid
            for sid in script_ids
            if api.get(f"/api/scripts/{sid}").json()["status"] == "approved"
        }
    stats = compile_stats(compile_data["records"], approved)
    runs = {
        executor: [
            vlexp.verdicts(vlexp.load(p))
            for p in sorted(args.dir.glob(f"{args.date}-{executor}-*.json"))
        ]
        for executor in ("adapter", "script")
    }
    tokens = stats["input_tokens"] + stats["output_tokens"]
    print(f"# E2 指标（{args.date}）\n")
    print(f"- 编译用例数 {stats['compiled']}：ok {stats['ok']}，")
    print(f"  invalid_output {stats['invalid_output']}，service_error {stats['service_error']}")
    print(f"- 通过静态检查 {stats['check_passed']}，被批准 {stats['approved']}")
    print(f"- **编译成功率** = {stats['approved']}/{stats['compiled']}")
    print(f"- **token 成本**：输入 {stats['input_tokens']}，输出 {stats['output_tokens']}，")
    print(f"  平均每条 {tokens / stats['compiled']:.1f}" if stats["compiled"] else "  —")
    if runs["adapter"] and runs["script"]:
        same, total = vlexp.agreement(runs["script"][0], runs["adapter"][0])
        print(f"- **首次成功率** = {same}/{total}")
    for executor, items in runs.items():
        same, total = vlexp.consistency(items)
        print(f"- **一致性**（{executor}，{len(items)} 次）= {same}/{total}")


if __name__ == "__main__":
    main()
