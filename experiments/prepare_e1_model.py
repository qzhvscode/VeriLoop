"""为 E1 准备工作模型：按 #104 增加 7 个状态与事件组合的专门预期（实验方案第 2 节前置）。

用法：
    uv run python experiments/prepare_e1_model.py --model <模型ID> --changed-by <姓名>
    uv run python experiments/prepare_e1_model.py --model <模型ID> --changed-by <姓名> --apply

不加 --apply 时只打印计划，不写入。

写入内容：
1. 登记一条变更请求，涉及 REQ-PAY-03、REQ-PAY-06、REQ-RFD-01、REQ-RFD-04、REQ-RFD-05；
2. 用 T16.3 编辑接口新增专门预期，已存在且内容相同的跳过；
3. 给 sm.seat、sm.refund_request、sm.order 追加对应的 illegal_events，三个条目随之退回草稿。

本脚本不评审条目，不建立基线。评审和建立基线由负责人完成，最后会打印需要负责人做的步骤。
TrainLab 业务规则沿用已冻结的 v1.7，本脚本不修改靶场。
"""

from __future__ import annotations

import argparse
import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import vlexp

REFUND_REJECTED = {
    "id": "out.sm_refund_resubmit_rejected",
    "kind": "reject",
    "http_status": 422,
    "error_code": "REFUND_NOT_ALLOWED",
    "assertions": [],
}
OUTCOMES = [
    {
        "id": "out.sm_seat_refund_available_rejected",
        "kind": "reject",
        "http_status": 422,
        "error_code": "REFUND_NOT_ALLOWED",
        "assertions": [],
    },
    {
        "id": "out.sm_seat_cancel_sold_rejected",
        "kind": "reject",
        "http_status": 409,
        "error_code": "ORDER_NOT_CANCELLABLE",
        "assertions": [],
    },
    REFUND_REJECTED,
    {
        "id": "out.sm_order_timeout_paid_unchanged",
        "kind": "accept",
        "http_status": None,
        "error_code": None,
        "assertions": [{"target": "order.status", "op": "eq", "expr": "'已支付'"}],
    },
    {
        "id": "out.sm_order_timeout_cancelled_unchanged",
        "kind": "accept",
        "http_status": None,
        "error_code": None,
        "assertions": [{"target": "order.status", "op": "eq", "expr": "'已取消'"}],
    },
]
# (状态机, 状态, 事件, 预期, 精化需求)；对应 #104 表中的 7 条用例
ILLEGAL_EVENTS = [
    ("sm.seat", "可售", "退票受理", "out.sm_seat_refund_available_rejected",
     ["REQ-RFD-01", "REQ-RFD-04"]),
    ("sm.seat", "已售", "订单取消或超时", "out.sm_seat_cancel_sold_rejected", ["REQ-PAY-06"]),
    ("sm.refund_request", "退款处理中", "提交", REFUND_REJECTED["id"], ["REQ-RFD-01"]),
    ("sm.refund_request", "退款成功", "提交", REFUND_REJECTED["id"], ["REQ-RFD-01"]),
    ("sm.refund_request", "退款失败", "提交", REFUND_REJECTED["id"], ["REQ-RFD-01", "REQ-RFD-05"]),
    ("sm.order", "已支付", "超时", "out.sm_order_timeout_paid_unchanged", ["REQ-PAY-03"]),
    ("sm.order", "已取消", "超时", "out.sm_order_timeout_cancelled_unchanged", ["REQ-PAY-03"]),
]  # fmt: skip
AFFECTED = ["REQ-PAY-03", "REQ-PAY-06", "REQ-RFD-01", "REQ-RFD-04", "REQ-RFD-05"]


def planned_machines(model: dict) -> dict[str, dict]:
    """返回需要更新的状态机新内容；已含相同组合的不重复追加。"""
    machines = {m["id"]: copy.deepcopy(m) for m in model["state_machines"]}
    changed: dict[str, dict] = {}
    for machine_id, state, event, outcome, refines in ILLEGAL_EVENTS:
        machine = changed.get(machine_id) or machines[machine_id]
        existing = [
            e
            for e in machine.get("illegal_events", [])
            if (e["state"], e["event"]) == (state, event)
        ]
        if existing:
            if existing[0]["outcome"] != outcome:
                raise SystemExit(f"{machine_id} 的 {state}/{event} 已有其他预期，请人工核对")
            continue
        machine.setdefault("illegal_events", []).append(
            {"state": state, "event": event, "outcome": outcome, "refines": refines}
        )
        changed[machine_id] = machine
    return changed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--model", required=True)
    parser.add_argument("--changed-by", required=True)
    parser.add_argument("--apply", action="store_true", help="实际写入；不加时只打印计划")
    args = parser.parse_args()

    with vlexp.guarded_client(vlexp.api_url()) as api:
        model = api.get(f"/api/models/{args.model}").json()["model"]
        existing = {o["id"]: o for o in model["outcomes"]}
        new_outcomes = []
        for outcome in OUTCOMES:
            if outcome["id"] in existing:
                if existing[outcome["id"]] != outcome:
                    sys.exit(f"预期 {outcome['id']} 已存在且内容不同，请人工核对")
                continue
            new_outcomes.append(outcome)
        machines = planned_machines(model)
        print(f"新增预期 {len(new_outcomes)} 条：{[o['id'] for o in new_outcomes]}")
        print(f"更新状态机 {len(machines)} 个：{sorted(machines)}")
        if not args.apply:
            print("未加 --apply，未写入任何内容")
            return

        if new_outcomes or machines:
            response = api.post(
                f"/api/models/{args.model}/change-requests",
                json={
                    "problem": "#104：7 个状态与事件组合落在默认非法事件预期上，"
                    "干净靶场出现 4 条 FAIL 和 2 条超时 SKIPPED",
                    "change": "为这些组合增加专门预期（拒绝 422/409 或超时后状态不变），"
                    "其余事件保留默认非法事件预期",
                    "affected": AFFECTED,
                },
            )
            response.raise_for_status()
            change_request = response.json()["id"]
            print(f"已登记变更请求 {change_request}")
        for outcome in new_outcomes:
            response = api.post(
                f"/api/models/{args.model}/outcomes",
                json={"changed_by": args.changed_by, "content": outcome},
            )
            response.raise_for_status()
        for machine_id, content in machines.items():
            response = api.put(f"/api/models/{args.model}/items/{machine_id}", json=content)
            if response.status_code != 200:
                sys.exit(f"更新 {machine_id} 失败：{response.text}")
        print("写入完成。负责人接下来：")
        print(f"  1. 复核并批准 {', '.join(sorted(machines)) or '（无）'}；")
        print("  2. 以上一基线为父基线、引用上面的变更请求建立 E1 基线，并记录内容哈希；")
        print("  3. 推导后在故障开关全关的实例上先跑 #104 的 7 条用例，再跑全量，FAIL 应为 0。")


if __name__ == "__main__":
    main()
