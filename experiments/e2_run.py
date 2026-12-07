"""E2 第 3 步：两种执行器各运行若干次（实验方案第 3 节）。

用法：
    uv run python experiments/e2_run.py --baseline TL-B1 --times 10

用例集固定为“当前有已批准脚本的用例”，两种执行器使用同一份用例集，先跑完手写适配层的 N 次，
再跑脚本执行器的 N 次。每次保存运行和执行记录的原始响应到
`experiments/results/E2/<日期>-<执行器>-<次序>.json`。
两种执行器的准备步骤都会先重置靶场；靶场须为干净实例，本脚本不调用故障开关接口。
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
    parser.add_argument("--times", type=int, default=10)
    args = parser.parse_args()

    date = vlexp.now()[:10]
    with vlexp.guarded_client(vlexp.api_url(), timeout=1800) as api:
        base = f"/api/baselines/{args.baseline}"
        case_ids = []
        for item in api.get(f"{base}/test-cases").json():
            case_id = item["test_case"]["id"]
            versions = api.get(f"{base}/test-cases/{case_id}/scripts").json()
            if any(v["status"] == "approved" for v in versions):
                case_ids.append(case_id)
        if not case_ids:
            sys.exit("没有已批准脚本的用例，请先编译并审查")
        print(f"用例集：{len(case_ids)} 条")
        for executor in ("adapter", "script"):
            for index in range(1, args.times + 1):
                started_at = vlexp.now()
                response = api.post(
                    f"{base}/runs", json={"case_ids": case_ids, "executor": executor}
                )
                response.raise_for_status()
                run = response.json()
                executions = api.get(f"/api/runs/{run['id']}/executions").json()
                path = vlexp.RESULTS / "E2" / f"{date}-{executor}-{index:02d}.json"
                vlexp.save(
                    path,
                    {
                        "experiment": "E2",
                        "executor": executor,
                        "index": index,
                        "baseline": args.baseline,
                        "case_ids": case_ids,
                        "started_at": started_at,
                        "finished_at": vlexp.now(),
                        "git_commit": vlexp.git_commit(),
                        "run": run,
                        "executions": executions,
                        "skipped": run["skipped"],
                    },
                )
                print(f"{path.name}: {run['counts']}")


if __name__ == "__main__":
    main()
