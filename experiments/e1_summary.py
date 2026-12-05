"""E1 原始数据汇总：按实验方案第 2.4 节筛出“候选检出用例”，供负责人对照真值清单填写记录表。

用法：
    uv run python experiments/e1_summary.py --date 2026-12-08

读取 `experiments/results/E1/<日期>-<组>-<轮次>.json`。输出 Markdown 到标准输出，不写记录表，
也不判断故障是否检出：本脚本不知道每轮开的是哪个故障。
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import vlexp


def group_summary(directory: Path, date: str, group: str) -> list[str]:
    clean_path = directory / f"{date}-{group}-clean.json"
    if not clean_path.exists():
        return [f"{group} 组：缺少干净运行 {clean_path.name}"]
    clean = vlexp.load(clean_path)
    clean_verdicts = vlexp.verdicts(clean)
    executed = [
        clean["case_requirements"].get(case_id, [])
        for case_id, verdict in clean_verdicts.items()
        if verdict != "SKIPPED"
    ]
    lines = [f"### {group} 组", ""]
    lines.append(f"- 干净运行结论：{clean['counts']}")
    false_alarms = sorted(c for c, v in clean_verdicts.items() if v == "FAIL")
    lines.append(f"- 干净误报（干净运行即 FAIL）：{len(false_alarms)} 条 {false_alarms}")
    rounds = sorted(
        (p for p in directory.glob(f"{date}-{group}-*.json") if p.stem.split("-")[-1].isdigit()),
        key=lambda p: int(p.stem.split("-")[-1]),
    )
    lines += ["", "| 轮次 | 候选检出用例（本轮 FAIL 且干净 PASS） | 本轮 ERROR | 本轮 BLOCKED |"]
    lines.append("|---|---|---|---|")
    for path in rounds:
        verdicts = vlexp.verdicts(vlexp.load(path))
        candidates = vlexp.detection_candidates(clean_verdicts, verdicts)
        errors = sorted(c for c, v in verdicts.items() if v == "ERROR")
        blocked = sorted(c for c, v in verdicts.items() if v == "BLOCKED")
        lines.append(
            f"| {path.stem.split('-')[-1]} | {', '.join(candidates) or '无'} | "
            f"{len(errors)} | {len(blocked)} |"
        )
    covered, total = vlexp.requirement_coverage(executed, clean["requirement_ids"])
    lines.insert(2, f"- 已执行用例 {len(executed)} 条，需求覆盖 {covered}/{total}")
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--date", required=True, help="结果文件名中的日期，例如 2026-12-08")
    parser.add_argument("--dir", type=Path, default=vlexp.RESULTS / "E1")
    args = parser.parse_args()

    print(f"# E1 原始数据汇总（{args.date}）\n")
    print("> 候选检出只按实验方案第 2.4 节机械筛选；是否检出由负责人对照真值清单判断。\n")
    generation = next(iter(args.dir.glob(f"{args.date}-B-generation.json")), None)
    for group in ("A", "B"):
        print("\n".join(group_summary(args.dir, args.date, group)))
        print()
    if generation:
        data = vlexp.load(generation)
        print("### B 组生成")
        print(f"- 模型：{data['provider']} / {data['model']}，提示词 {data['prompt_version']}")
        print(f"- 温度 {data['temperature']}，随机种子 {data['seed']}")
        print(f"- token：输入 {data['input_tokens']}，输出 {data['output_tokens']}")
        print(f"- 有效用例 {len(data['valid_cases'])} 条，无效 {len(data['invalid_cases'])} 条")


if __name__ == "__main__":
    main()
