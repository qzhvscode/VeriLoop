"""E1 B 组：让大模型直接生成用例（实验方案第 2.2 节）。

用法：
    uv run python experiments/e1_generate.py --baseline TL-B1

大模型配置读取 `VL_LLM_*`（ADR-006），温度固定为 0。输出保存为
`experiments/results/E1/<日期>-B-generation.json`，格式错误的用例只计数和记原因，不修补。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import vlexp

from veriloop.adapters.script_compiler import LLMUnavailable
from veriloop_api.llm import OpenAICompatibleLLM, load_llm_settings

SYSTEM_PROMPT = """你是软件测试工程师。
下面给出一个火车票订票系统的需求原文、可观察量词表和输入变量词表。
请为这些需求设计黑盒测试用例，覆盖正常情况和应当被拒绝的情况。

只输出一个 JSON 对象，格式为 {"cases": [用例, ...]}。每条用例：
{
  "requirement": "需求编号，必须取自需求列表",
  "inputs": {"变量编号": 取值, ...},   // 变量编号必须取自变量词表
  "expected": 预期结果
}
预期结果二选一：
- 拒绝：{"kind": "reject", "http_status": 4xx 整数, "error_code": "错误码"}
- 接受：{"kind": "accept", "assertions": [断言, ...]}，
  每条断言为 {"target": "观察量编号", "op": "eq|ne|in", "expr": "表达式"}，
  其中 target 必须取自观察量词表；expr 为字符串，字符串字面量用单引号，例如 "'已支付'"。
不要输出 JSON 以外的任何文字。"""

PROMPT_VERSION = "e1_generate@" + hashlib.sha256(SYSTEM_PROMPT.encode()).hexdigest()[:8]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--baseline", required=True)
    args = parser.parse_args()

    settings = load_llm_settings()
    if settings is None:
        sys.exit("未配置 VL_LLM_API_KEY，无法生成 B 组用例")
    with vlexp.guarded_client(vlexp.api_url()) as api:
        response = api.get(f"/api/baselines/{args.baseline}")
        response.raise_for_status()
        snapshot = response.json()["snapshot"]

    glossary = vlexp.b_group_inputs(snapshot)
    user = json.dumps(glossary, ensure_ascii=False, indent=2)
    llm = OpenAICompatibleLLM(settings, timeout=300)
    started_at = vlexp.now()
    begin = time.monotonic()
    try:
        reply = llm.complete(SYSTEM_PROMPT, user, temperature=0.0)
    except LLMUnavailable as error:
        sys.exit(f"大模型服务不可用：{error}")
    duration_ms = int((time.monotonic() - begin) * 1000)

    valid, invalid = [], []
    try:
        cases = json.loads(reply.text)["cases"]
        if not isinstance(cases, list):
            raise TypeError("cases 不是数组")
    except (json.JSONDecodeError, KeyError, TypeError) as error:
        cases = []
        invalid.append({"index": None, "reason": f"整体输出不是约定格式：{error}"})
    for index, case in enumerate(cases):
        reason = vlexp.validate_b_case(case, glossary)
        if reason:
            invalid.append({"index": index, "reason": reason, "case": case})
        else:
            valid.append({"id": f"B-{index + 1:03d}", **case})

    path = vlexp.RESULTS / "E1" / f"{started_at[:10]}-B-generation.json"
    vlexp.save(
        path,
        {
            "experiment": "E1",
            "group": "B",
            "baseline": args.baseline,
            "provider": settings.provider,
            "model": settings.model,
            "prompt_version": PROMPT_VERSION,
            "system_prompt": SYSTEM_PROMPT,
            "user_prompt": user,
            "temperature": 0.0,
            "seed": "无",
            "input_tokens": reply.input_tokens,
            "output_tokens": reply.output_tokens,
            "started_at": started_at,
            "duration_ms": duration_ms,
            "git_commit": vlexp.git_commit(),
            "raw_output": reply.text,
            "valid_cases": valid,
            "invalid_cases": invalid,
        },
    )
    print(f"已保存 {path}：有效 {len(valid)} 条，无效 {len(invalid)} 条")


if __name__ == "__main__":
    main()
