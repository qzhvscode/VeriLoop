"""E2 第 1 步：对用例集中的每条用例编译一次脚本（实验方案第 3 节）。

用法：
    uv run python experiments/e2_compile.py --baseline TL-B1 [--cases ID ...]

通过 VeriLoop 编译接口调用，模型配置由 API 进程的 `VL_LLM_*` 决定。逐条保存接口原始响应到
`experiments/results/E2/<日期>-compile.json`。编译后由负责人在脚本审查页批准或驳回。
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import vlexp


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--baseline", required=True)
    parser.add_argument("--cases", nargs="*", help="默认为基线全部用例")
    args = parser.parse_args()

    started_at = vlexp.now()
    records = []
    with vlexp.guarded_client(vlexp.api_url(), timeout=600) as api:
        case_ids = args.cases or [
            c["test_case"]["id"]
            for c in api.get(f"/api/baselines/{args.baseline}/test-cases").json()
        ]
        for case_id in case_ids:
            response = api.post(f"/api/baselines/{args.baseline}/test-cases/{case_id}/scripts")
            records.append(
                {"case_id": case_id, "status_code": response.status_code, "body": response.json()}
            )
            print(f"{case_id}: HTTP {response.status_code}")
            if response.status_code == 503:
                print("大模型服务不可用，停止编译；已编译的记录照常保存")
                break
    path = vlexp.RESULTS / "E2" / f"{started_at[:10]}-compile.json"
    vlexp.save(
        path,
        {
            "experiment": "E2",
            "step": "compile",
            "baseline": args.baseline,
            "started_at": started_at,
            "finished_at": vlexp.now(),
            "git_commit": vlexp.git_commit(),
            "records": records,
        },
    )
    print(f"已保存 {path}")


if __name__ == "__main__":
    main()
