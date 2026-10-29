// Requirements Review Page (需求评审)
// Refactored to Claude / Anthropic Editorial Standard

import React, { useState } from "react";
import {
  Sparkles,
  Check,
  Edit3,
  ShieldCheck,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { ThinkingBlock, ThinkingText } from "@/components/status";

interface ConstraintItem {
  id: string;
  reqCode: string;
  field: string;
  rule: string;
  status: "draft" | "approved" | "modified";
  confidence: string;
}

export const RequirementsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"all" | "pending" | "approved">("all");

  const constraints: ConstraintItem[] = [
    {
      id: "CN-001",
      reqCode: "REQ-ORD-01",
      field: "passenger_phone",
      rule: "中国大陆 11 位手机号，必须以 1 开头且第二位为 3-9",
      status: "approved",
      confidence: "99.4%",
    },
    {
      id: "CN-002",
      reqCode: "REQ-ORD-02",
      field: "passenger_id_card",
      rule: "18 位居民身份证号，前 17 位数字，第 18 位按 ISO 7064:1983.MOD 11-2 计算校验码",
      status: "approved",
      confidence: "98.8%",
    },
    {
      id: "CN-014",
      reqCode: "REQ-RFD-03",
      field: "refund_fee_rate",
      rule: "开车前不足 24 小时，退票核收 20% 手续费；最低 2 元，按 0.1 元四舍五入",
      status: "draft",
      confidence: "97.2%",
    },
  ];

  const filtered = constraints.filter((item) => {
    if (activeTab === "pending") return item.status === "draft";
    if (activeTab === "approved") return item.status === "approved" || item.status === "modified";
    return true;
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="需求评审"
        description="对比大模型抽取的约束模型草稿与人工审核版本。审核字段域、数值区间与状态转移规则，锁定形成受控需求基线。"
        tag="M1 约束提取与评审"
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-muted px-2.5 py-1 bg-surface-card rounded-md border border-hairline">
              当前基线: v1.3 (CR-003)
            </span>
          </div>
        }
      />

      {/* 陶土色品牌微光提示 (Terracotta Accent Shimmer) */}
      <div className="p-3.5 px-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 claude-thinking-dot" aria-hidden="true" />
          <ThinkingText variant="accent" className="font-serif">
            Claude-3.5-Sonnet 实时解析约束边界中 · 字段规则严格依据《业务规则基线 v1.3》
          </ThinkingText>
        </div>
        <span className="text-muted font-mono text-[11px] shrink-0">
          锁定基线: 14 条规则全部就绪
        </span>
      </div>

      {/* Claude 风格的大模型抽取监控块 */}
      <section aria-labelledby="requirements-ai-status">
        <ThinkingBlock
          status="completed"
          durationSeconds={4}
          title="大模型约束抽取引擎"
          summary="已完成需求文本解析 · 提取出 14 项字段约束与状态机转移条件"
          variant="accent"
          showShimmer={true}
          defaultExpanded={true}
        >
          <div className="space-y-1 font-mono text-xs">
            <div>[输入文档] docs/trainlab/业务规则基线.md (v1.3)</div>
            <div>[抽取算法] 严格 Pydantic 结构化校验，杜绝大模型猜造预期</div>
            <div>[模型信息] Claude-3.5-Sonnet · Temperature=0.0 · PromptVersion=v1.2</div>
            <div className="text-amber-800 dark:text-amber-300">
              [红线提醒] AGENTS.md 第 3.4 条：大模型输出一律视为草稿，须经人工评审锁定后方可入库。
            </div>
          </div>
        </ThinkingBlock>
      </section>

      {/* 对比评审双栏工作台 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 左栏：大模型草稿抽检区 */}
        <div className="p-6 rounded-xl border border-hairline bg-surface-card space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" aria-hidden="true" />
              <h2 className="font-serif font-medium text-base text-ink">
                大模型抽取草稿 (AI Draft)
              </h2>
            </div>
            <span className="text-xs font-mono text-muted">置信度 &gt; 95%</span>
          </div>

          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={`draft-${item.id}`}
                className="p-4 rounded-lg bg-canvas border border-hairline space-y-2 hover:border-muted transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      {item.id}
                    </span>
                    <span className="text-xs font-mono text-muted">
                      ({item.reqCode})
                    </span>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-surface-strong text-muted">
                    置信度 {item.confidence}
                  </span>
                </div>

                <div className="font-mono text-xs text-ink">
                  字段: <span className="font-semibold">{item.field}</span>
                </div>
                <p className="text-xs text-body leading-relaxed">
                  {item.rule}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 右栏：人工确认基线与审批操作区 */}
        <div className="p-6 rounded-xl border border-hairline bg-surface-card space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
              <h2 className="font-serif font-medium text-base text-ink">
                受控需求基线 (Controlled Baseline)
              </h2>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                  activeTab === "all" ? "bg-primary text-white" : "text-muted"
                }`}
              >
                全部
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("pending")}
                className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                  activeTab === "pending" ? "bg-primary text-white" : "text-muted"
                }`}
              >
                待评审
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={`baseline-${item.id}`}
                className="p-4 rounded-lg bg-canvas border border-hairline space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">
                      {item.id}
                    </span>
                    {item.status === "approved" ? (
                      <span className="text-[11px] font-sans px-2 py-0.5 rounded-full bg-[#e1eee3] text-[#2e7346] dark:bg-[#1f3326] dark:text-[#86d19f] font-medium flex items-center gap-1">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>已锁定基线</span>
                      </span>
                    ) : (
                      <span className="text-[11px] font-sans px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium">
                        待人工审核
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`修改约束 ${item.id}`}
                      className="p-1 px-2 rounded border border-hairline hover:bg-surface text-xs font-medium text-muted hover:text-ink flex items-center gap-1 transition-colors"
                    >
                      <Edit3 className="w-3 h-3" aria-hidden="true" />
                      <span>修改</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`通过约束 ${item.id} 入库`}
                      className="p-1 px-2 rounded bg-primary hover:bg-primary-hover text-white text-xs font-medium flex items-center gap-1 shadow-2xs transition-colors"
                    >
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>通过</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs text-body leading-relaxed">
                  {item.rule}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
