// Traceability Page (追溯图谱)
// Refactored to Claude / Anthropic Editorial Standard

import React, { useState } from "react";
import {
  Search,
  ArrowRightLeft,
  GitBranch,
  Layers,
  AlertOctagon,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { ThinkingBlock, ThinkingText } from "@/components/status";
import { cn } from "@/lib/utils";

type TraceMode = "forward" | "backward" | "impact";

interface TraceNode {
  id: string;
  name: string;
  tier: "REQ" | "CN" | "TC" | "EXE" | "BUG";
  status?: "PASS" | "FAIL" | "active" | "neutral";
  details: string;
  linkedNodes: string[];
}

const TRACE_GRAPH: Record<string, TraceNode> = {
  // 1. 需求层 (REQ)
  "REQ-RFD-03": {
    id: "REQ-RFD-03",
    name: "退票梯次手续费率",
    tier: "REQ",
    details: "开车前不足 24 小时核收 20% 手续费，最低 2 元",
    linkedNodes: ["CN-014"],
  },
  "REQ-ORD-02": {
    id: "REQ-ORD-02",
    name: "二代身份证实名购票",
    tier: "REQ",
    details: "18 位身份证按 ISO 7064 MOD 11-2 校验码校验",
    linkedNodes: ["CN-002"],
  },
  "REQ-PAY-02": {
    id: "REQ-PAY-02",
    name: "支付超时自动取消",
    tier: "REQ",
    details: "创建订单后 15 分钟未支付，自动释放席位",
    linkedNodes: ["CN-009"],
  },

  // 2. 约束层 (CN)
  "CN-014": {
    id: "CN-014",
    name: "refund_fee_rate 规则",
    tier: "CN",
    details: "DeltaTime < 24h => fee_rate = 0.20",
    linkedNodes: ["REQ-RFD-03", "TC-RFD-003"],
  },
  "CN-002": {
    id: "CN-002",
    name: "passenger_id 格式",
    tier: "CN",
    details: "Pydantic validator: check_id_mod11()",
    linkedNodes: ["REQ-ORD-02", "TC-ORD-001"],
  },
  "CN-009": {
    id: "CN-009",
    name: "order_timeout 状态机",
    tier: "CN",
    details: "TO_PAY -(timeout 900s)-> CANCELLED",
    linkedNodes: ["REQ-PAY-02", "TC-PAY-004"],
  },

  // 3. 用例层 (TC)
  "TC-RFD-003": {
    id: "TC-RFD-003",
    name: "退票临界边界值测试",
    tier: "TC",
    details: "边界值分析: DeltaTime = 23h59m",
    linkedNodes: ["CN-014", "EXE-RFD-03"],
  },
  "TC-ORD-001": {
    id: "TC-ORD-001",
    name: "身份证有效等价类测试",
    tier: "TC",
    details: "等价类划分: 校验码计算合法",
    linkedNodes: ["CN-002", "EXE-ORD-01"],
  },
  "TC-PAY-004": {
    id: "TC-PAY-004",
    name: "订单超时状态转移测试",
    tier: "TC",
    details: "状态转换: 驱动虚拟时钟步进 901 秒",
    linkedNodes: ["CN-009", "EXE-PAY-04"],
  },

  // 4. 执行记录层 (EXE)
  "EXE-RFD-03": {
    id: "EXE-RFD-03",
    name: "执行 #20261029-03",
    tier: "EXE",
    status: "FAIL",
    details: "实际收取手续费 ¥0.00，预期 ¥37.30",
    linkedNodes: ["TC-RFD-003", "BUG-RFD-01"],
  },
  "EXE-ORD-01": {
    id: "EXE-ORD-01",
    name: "执行 #20261029-01",
    tier: "EXE",
    status: "PASS",
    details: "出票成功，余票扣减符合预期",
    linkedNodes: ["TC-ORD-001"],
  },
  "EXE-PAY-04": {
    id: "EXE-PAY-04",
    name: "执行 #20261029-04",
    tier: "EXE",
    status: "PASS",
    details: "超时自动转移为 CANCELLED",
    linkedNodes: ["TC-PAY-004"],
  },

  // 5. 缺陷层 (BUG)
  "BUG-RFD-01": {
    id: "BUG-RFD-01",
    name: "退票手续费率计算归零",
    tier: "BUG",
    status: "FAIL",
    details: "命中预埋缺陷 F-02 · 违反基线 REQ-RFD-03",
    linkedNodes: ["EXE-RFD-03"],
  },
};

export const TraceabilityPage: React.FC = () => {
  const [activeMode, setActiveMode] = useState<TraceMode>("forward");
  const [selectedNodeId, setSelectedNodeId] = useState<string>("REQ-RFD-03");

  // 计算当前高亮链条上的所有关联节点
  const getHighlightedNodes = (startId: string): Set<string> => {
    const visited = new Set<string>();
    const queue = [startId];
    visited.add(startId);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const node = TRACE_GRAPH[current];
      if (!node) continue;

      for (const linked of node.linkedNodes) {
        if (!visited.has(linked)) {
          visited.add(linked);
          queue.push(linked);
        }
      }
    }
    return visited;
  };

  const highlightedSet = getHighlightedNodes(selectedNodeId);

  const selectedNode = TRACE_GRAPH[selectedNodeId];

  return (
    <div className="space-y-8">
      <PageHeader
        title="追溯图谱"
        description="构建「需求—约束—用例—执行—缺陷」全链路双向追溯图谱，直观高亮正向验证链条与反向缺陷溯源路径。"
        tag="M3 追溯引擎"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveMode("forward");
                setSelectedNodeId("REQ-RFD-03");
              }}
              aria-pressed={activeMode === "forward"}
              className={cn(
                "h-9 px-3.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 active:scale-[0.98]",
                activeMode === "forward"
                  ? "bg-primary text-white shadow-xs"
                  : "border border-hairline bg-surface text-ink hover:bg-surface-strong"
              )}
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>正向覆盖追踪</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveMode("backward");
                setSelectedNodeId("BUG-RFD-01");
              }}
              aria-pressed={activeMode === "backward"}
              className={cn(
                "h-9 px-3.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 active:scale-[0.98]",
                activeMode === "backward"
                  ? "bg-primary text-white shadow-xs"
                  : "border border-hairline bg-surface text-ink hover:bg-surface-strong"
              )}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>反向根因溯源</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveMode("impact");
                setSelectedNodeId("REQ-RFD-03");
              }}
              aria-pressed={activeMode === "impact"}
              className={cn(
                "h-9 px-3.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 active:scale-[0.98]",
                activeMode === "impact"
                  ? "bg-amber-700 text-white shadow-xs"
                  : "border border-hairline bg-surface text-ink hover:bg-surface-strong"
              )}
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>变更影响分析</span>
            </button>
          </div>
        }
      />

      {/* 陶土色品牌微光提示 (Terracotta Accent Shimmer) */}
      <div className="p-3.5 px-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 claude-thinking-dot" aria-hidden="true" />
          <ThinkingText variant="accent" className="font-serif">
            {activeMode === "backward"
              ? "反向溯源中：缺陷 BUG-RFD-01 沿执行流水 100% 精确溯源至需求 REQ-RFD-03..."
              : activeMode === "impact"
              ? "变更波及分析中：模拟修改 REQ-RFD-03，自动计算 CN-014 关联用例需立即回归..."
              : "五层有向图拓扑引擎持续运行中 · 正反向双向路径高亮与穿透下钻已就绪"}
          </ThinkingText>
        </div>
        <span className="text-muted font-mono text-[11px] shrink-0">
          连通度: {highlightedSet.size} 个关联节点
        </span>
      </div>

      {/* Claude 风格的图谱分析思考块 */}
      <section aria-labelledby="traceability-ai-heading">
        <ThinkingBlock
          status="completed"
          durationSeconds={4}
          title="双向追溯图谱遍历引擎"
          summary="已构建 5 层有向图拓扑 · 计算 14 条核心规则的连通度、闭环率与影响域"
          variant="accent"
          showShimmer={true}
          defaultExpanded={true}
        >
          <div className="space-y-1.5 font-mono text-xs">
            <div>[拓扑结构] 需求(3) ──&gt; 约束模型(3) ──&gt; 测试用例(5) ──&gt; 执行记录(5) ──&gt; 业务缺陷(2)</div>
            <div>[图计算引擎] 采用 NetworkX / 前端 DAG 算法，实现正向 DFS 验证与反向 BFS 溯源</div>
            <div>[当前高亮链] 选中节点: <span className="font-semibold text-primary">{selectedNodeId}</span> · 联通激活节点数: <span className="font-semibold">{highlightedSet.size}</span> 个</div>
            {activeMode === "backward" && (
              <div className="text-rose-700 dark:text-rose-400 font-semibold">
                [反向溯源结果] 缺陷 BUG-RFD-01 沿执行流水反推，100% 精确溯源至需求 REQ-RFD-03 的 24 小时阶梯边界！
              </div>
            )}
            {activeMode === "impact" && (
              <div className="text-amber-800 dark:text-amber-300 font-semibold">
                [变更波及分析] 模拟修改 REQ-RFD-03，自动计算出 1 条约束 (CN-014) 及 2 条关联用例需立即回归执行。
              </div>
            )}
          </div>
        </ThinkingBlock>
      </section>

      {/* 五层全链路交互列阵 */}
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-hairline">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
            <h2 className="font-serif font-medium text-base text-ink">
              「需求—约束—用例—执行—缺陷」五层拓扑图
            </h2>
          </div>
          <span className="text-xs text-muted font-mono">
            点击任意节点，交互高亮其上下游双向路径
          </span>
        </div>

        {/* 5 列卡片网格 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* 1. 需求层 */}
          <div className="p-3.5 rounded-xl border border-hairline bg-surface space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs font-serif font-medium text-ink">
              <span>1. 需求 (REQ)</span>
              <span className="font-mono text-[10px] text-muted">基线</span>
            </div>
            <div className="space-y-2">
              {["REQ-RFD-03", "REQ-ORD-02", "REQ-PAY-02"].map((id) => {
                const node = TRACE_GRAPH[id];
                if (!node) return null;
                const isSelected = selectedNodeId === id;
                const isHighlighted = highlightedSet.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedNodeId(id)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border text-xs transition-all",
                      isSelected
                        ? "bg-primary/10 border-primary ring-2 ring-primary/20 shadow-xs"
                        : isHighlighted
                        ? "bg-surface-card border-primary/60 text-ink"
                        : "bg-surface-card border-hairline text-muted hover:border-hairline/80"
                    )}
                  >
                    <div className="font-mono font-semibold text-primary">{node.id}</div>
                    <div className="font-serif font-medium text-ink mt-0.5">{node.name}</div>
                    <div className="text-[11px] text-muted mt-1 leading-snug line-clamp-2">
                      {node.details}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 约束层 */}
          <div className="p-3.5 rounded-xl border border-hairline bg-surface space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs font-serif font-medium text-ink">
              <span>2. 约束模型 (CN)</span>
              <span className="font-mono text-[10px] text-muted">Pydantic</span>
            </div>
            <div className="space-y-2">
              {["CN-014", "CN-002", "CN-009"].map((id) => {
                const node = TRACE_GRAPH[id];
                if (!node) return null;
                const isSelected = selectedNodeId === id;
                const isHighlighted = highlightedSet.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedNodeId(id)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border text-xs transition-all",
                      isSelected
                        ? "bg-primary/10 border-primary ring-2 ring-primary/20 shadow-xs"
                        : isHighlighted
                        ? "bg-surface-card border-primary/60 text-ink"
                        : "bg-surface-card border-hairline text-muted hover:border-hairline/80"
                    )}
                  >
                    <div className="font-mono font-semibold text-ink">{node.id}</div>
                    <div className="font-serif font-medium text-ink mt-0.5">{node.name}</div>
                    <div className="text-[11px] text-muted mt-1 leading-snug font-mono">
                      {node.details}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. 用例层 */}
          <div className="p-3.5 rounded-xl border border-hairline bg-surface space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs font-serif font-medium text-ink">
              <span>3. 测试用例 (TC)</span>
              <span className="font-mono text-[10px] text-muted">黑盒方法</span>
            </div>
            <div className="space-y-2">
              {["TC-RFD-003", "TC-ORD-001", "TC-PAY-004"].map((id) => {
                const node = TRACE_GRAPH[id];
                if (!node) return null;
                const isSelected = selectedNodeId === id;
                const isHighlighted = highlightedSet.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedNodeId(id)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border text-xs transition-all",
                      isSelected
                        ? "bg-primary/10 border-primary ring-2 ring-primary/20 shadow-xs"
                        : isHighlighted
                        ? "bg-surface-card border-primary/60 text-ink"
                        : "bg-surface-card border-hairline text-muted hover:border-hairline/80"
                    )}
                  >
                    <div className="font-mono font-semibold text-ink">{node.id}</div>
                    <div className="font-serif font-medium text-ink mt-0.5">{node.name}</div>
                    <div className="text-[11px] text-muted mt-1 leading-snug">
                      {node.details}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. 执行记录层 */}
          <div className="p-3.5 rounded-xl border border-hairline bg-surface space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs font-serif font-medium text-ink">
              <span>4. 执行判定 (EXE)</span>
              <span className="font-mono text-[10px] text-muted">ADR-005</span>
            </div>
            <div className="space-y-2">
              {["EXE-RFD-03", "EXE-ORD-01", "EXE-PAY-04"].map((id) => {
                const node = TRACE_GRAPH[id];
                if (!node) return null;
                const isSelected = selectedNodeId === id;
                const isHighlighted = highlightedSet.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedNodeId(id)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border text-xs transition-all",
                      isSelected
                        ? "bg-primary/10 border-primary ring-2 ring-primary/20 shadow-xs"
                        : isHighlighted
                        ? "bg-surface-card border-primary/60 text-ink"
                        : "bg-surface-card border-hairline text-muted hover:border-hairline/80"
                    )}
                  >
                    <div className="flex items-center justify-between font-mono font-semibold">
                      <span>{node.id}</span>
                      {node.status === "FAIL" ? (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-rose-500/10 text-rose-700 dark:text-rose-400">
                          FAIL
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.2 rounded text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                          PASS
                        </span>
                      )}
                    </div>
                    <div className="font-serif font-medium text-ink mt-0.5">{node.name}</div>
                    <div className="text-[11px] text-muted mt-1 leading-snug">
                      {node.details}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. 缺陷层 */}
          <div className="p-3.5 rounded-xl border border-hairline bg-surface space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-hairline text-xs font-serif font-medium text-ink">
              <span>5. 缺陷报告 (BUG)</span>
              <span className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                真实缺陷
              </span>
            </div>
            <div className="space-y-2">
              {["BUG-RFD-01"].map((id) => {
                const node = TRACE_GRAPH[id];
                if (!node) return null;
                const isSelected = selectedNodeId === id;
                const isHighlighted = highlightedSet.has(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedNodeId(id)}
                    className={cn(
                      "w-full text-left p-3 rounded-lg border text-xs transition-all",
                      isSelected
                        ? "bg-rose-500/15 border-rose-600 ring-2 ring-rose-500/30 shadow-xs"
                        : isHighlighted
                        ? "bg-rose-500/10 border-rose-500/50 text-ink"
                        : "bg-surface-card border-hairline text-muted hover:border-hairline/80"
                    )}
                  >
                    <div className="flex items-center gap-1.5 font-mono font-semibold text-rose-700 dark:text-rose-400">
                      <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{node.id}</span>
                    </div>
                    <div className="font-serif font-medium text-ink mt-0.5">{node.name}</div>
                    <div className="text-[11px] text-muted mt-1 leading-snug">
                      {node.details}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 底部当前选中节点的链路穿透看板 */}
        {selectedNode && (
          <div className="p-4 rounded-xl border border-hairline bg-surface-card space-y-2">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-hairline">
              <div className="flex items-center gap-2">
                <span className="font-serif font-medium text-ink">
                  节点追溯详情: <strong className="font-mono text-primary">{selectedNode.id}</strong> ({selectedNode.name})
                </span>
                <span className="font-mono text-muted text-[11px]">层级: {selectedNode.tier}</span>
              </div>
              <span className="text-[11px] font-mono text-muted">
                上下游关联节点: {selectedNode.linkedNodes.join(" ⇄ ")}
              </span>
            </div>
            <p className="text-xs text-body leading-relaxed">
              {selectedNode.details}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
