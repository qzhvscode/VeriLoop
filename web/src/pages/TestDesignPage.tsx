// Test Design Page (测试设计)
// Refactored to Claude / Anthropic Editorial Standard

import React, { useState } from "react";
import {
  GitFork,
  SlidersHorizontal,
  Sparkles,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Download,
  Layers,
  Code2,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { PageHeader } from "@/components/common/PageHeader";
import { ThinkingBlock, ThinkingText } from "@/components/status";
import { cn } from "@/lib/utils";

type BlackBoxMethod = "ALL" | "EP" | "BVA" | "DT" | "ST";

interface DerivationChain {
  reqCode: string;
  constraintId: string;
  method: string;
  boundaryOrClass: string;
  inputPayload: Record<string, unknown>;
  expectedOracle: {
    status: number | string;
    verdict: "PASS" | "FAIL";
    feeRate?: string;
    feeAmount?: string;
    stateTransition?: string;
    assertion: string;
  };
}

interface TestCaseItem {
  id: string;
  title: string;
  methodCode: BlackBoxMethod;
  methodLabel: string;
  category: "VALID" | "INVALID" | "BOUNDARY" | "TRANSITION";
  chain: DerivationChain;
}

const TEST_CASES: TestCaseItem[] = [
  {
    id: "TC-RFD-003",
    title: "发车前不足 24 小时退票核收 20% 手续费 (DeltaTime = 23h59m)",
    methodCode: "BVA",
    methodLabel: "边界值分析",
    category: "BOUNDARY",
    chain: {
      reqCode: "REQ-RFD-03",
      constraintId: "CN-014",
      method: "边界值分析 (上点/内点/离点)",
      boundaryOrClass: "DeltaTime = 23h59m (离点: 24h00m 临界下界)",
      inputPayload: {
        ticket_id: "TK-20261029-001",
        departure_time: "2026-10-30T10:00:00Z",
        refund_request_time: "2026-10-29T10:01:00Z",
        ticket_price: 186.5,
      },
      expectedOracle: {
        status: 200,
        verdict: "PASS",
        feeRate: "20%",
        feeAmount: "¥37.30",
        assertion: "refund_rate == 0.20 且 fee_amount == 37.30 (四舍五入精确到 0.1 元)",
      },
    },
  },
  {
    id: "TC-ORD-001",
    title: "二代居民身份证 18 位有效校验码合法购票",
    methodCode: "EP",
    methodLabel: "等价类划分",
    category: "VALID",
    chain: {
      reqCode: "REQ-ORD-02",
      constraintId: "CN-002",
      method: "等价类划分 (有效等价类)",
      boundaryOrClass: "EC-VAL-01: 符合 ISO 7064:1983.MOD 11-2",
      inputPayload: {
        passenger_name: "张伟",
        id_card: "110101199003072379",
        train_no: "G101",
        seat_type: "SECOND_CLASS",
      },
      expectedOracle: {
        status: 200,
        verdict: "PASS",
        stateTransition: "INVENTORY - 1",
        assertion: "身份校验通过，创建订单并锁定席位 1 张",
      },
    },
  },
  {
    id: "TC-ORD-005",
    title: "乘车人手机号非 1 开头非法格式拒绝下单",
    methodCode: "EP",
    methodLabel: "等价类划分",
    category: "INVALID",
    chain: {
      reqCode: "REQ-ORD-01",
      constraintId: "CN-001",
      method: "等价类划分 (无效等价类)",
      boundaryOrClass: "EC-INV-01: 长度 11 位但首位非 1 (首位 2)",
      inputPayload: {
        passenger_phone: "23812345678",
        passenger_name: "李四",
        train_no: "G101",
      },
      expectedOracle: {
        status: 400,
        verdict: "PASS",
        assertion: "HTTP 400 Bad Request, 错误代码 INVALID_PHONE_FORMAT",
      },
    },
  },
  {
    id: "TC-PAY-004",
    title: "待支付订单超时未支付自动取消释放库存",
    methodCode: "ST",
    methodLabel: "状态转换测试",
    category: "TRANSITION",
    chain: {
      reqCode: "REQ-PAY-02",
      constraintId: "CN-009",
      method: "状态转换测试 (1-switch 覆盖)",
      boundaryOrClass: "ST-TRANS-03: TO_PAY ──(Clock +15m)──> CANCELLED",
      inputPayload: {
        order_id: "ORD-20261029-8801",
        initial_status: "TO_PAY",
        clock_step_seconds: 901,
      },
      expectedOracle: {
        status: 200,
        verdict: "PASS",
        stateTransition: "TO_PAY -> CANCELLED",
        assertion: "订单状态变更为 CANCELLED，锁定席位归还余票池",
      },
    },
  },
  {
    id: "TC-DT-002",
    title: "判定表多条件覆盖 · 学生票凭证与乘车优惠区间核验",
    methodCode: "DT",
    methodLabel: "判定表法",
    category: "BOUNDARY",
    chain: {
      reqCode: "REQ-QRY-04",
      constraintId: "CN-006",
      method: "判定表驱动测试 (真值组合化简)",
      boundaryOrClass: "RULE-04: 有学生证 + 在优惠区间 + 非寒暑假 -> 仅原价购票",
      inputPayload: {
        passenger_type: "STUDENT",
        has_verified_card: true,
        in_discount_period: false,
      },
      expectedOracle: {
        status: 200,
        verdict: "PASS",
        assertion: "discount_rate == 1.0 (非优惠期不享受 75 折)",
      },
    },
  },
];

export const TestDesignPage: React.FC = () => {
  const [selectedMethod, setSelectedMethod] = useState<BlackBoxMethod>("ALL");
  const [expandedCases, setExpandedCases] = useState<Record<string, boolean>>({
    "TC-RFD-003": true, // 默认展开第一条，清晰展示推导链
  });
  const [isDeriving, setIsDeriving] = useState(false);

  const handleStartDerivation = () => {
    setIsDeriving(true);
    setTimeout(() => {
      setIsDeriving(false);
    }, 3200);
  };

  const toggleCase = (id: string) => {
    setExpandedCases((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const filteredCases = TEST_CASES.filter((tc) =>
    selectedMethod === "ALL" ? true : tc.methodCode === selectedMethod
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="测试设计"
        description="基于等价类、边界值、判定表与状态转换四种经典黑盒方法确定性推导测试用例，完整记录透明推导依据与 Oracle 预期。"
        tag="M1 测试设计引擎"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="导出测试套件"
              className="h-9 px-3.5 rounded-md border border-hairline bg-surface text-ink text-xs font-medium hover:bg-surface-strong transition-all flex items-center gap-1.5 active:scale-[0.98]"
            >
              <Download className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
              <span>导出测试套件</span>
            </button>
            <button
              type="button"
              onClick={handleStartDerivation}
              disabled={isDeriving}
              aria-label="运行黑盒算法重新推导用例"
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium transition-all flex items-center gap-1.5 active:scale-[0.98] shadow-xs disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isDeriving ? "算法推导中..." : "重新推导用例 (24)"}</span>
            </button>
          </div>
        }
      />

      {/* 陶土色品牌微光提示 (Terracotta Accent Shimmer) */}
      <div className="p-3.5 px-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 claude-thinking-dot" aria-hidden="true" />
          <ThinkingText variant="accent" className="font-serif">
            {isDeriving
              ? "正在运行四大黑盒算法：针对 DeltaTime 计算离点 (23h59m) 与 48h 阶梯下界..."
              : "四大黑盒算法形式化推导引擎就绪 · 杜绝大模型随机猜想 · 100% 形式化确定性映射"}
          </ThinkingText>
        </div>
        <span className="text-muted font-mono text-[11px] shrink-0">
          四种经典算法全覆盖
        </span>
      </div>

      {/* Claude 风格的大模型与确定性黑盒推导思考块 */}
      <section aria-labelledby="test-design-ai-heading">
        <ThinkingBlock
          status={isDeriving ? "thinking" : "completed"}
          durationSeconds={isDeriving ? 2 : 6}
          title="黑盒推导引擎核心计算链"
          summary={
            isDeriving
              ? "正在基于四大经典黑盒算法推导确定性测试用例..."
              : "已深度思考 6 秒 · 14 条受控约束模型完成确定性方法学映射与边界计算"
          }
          variant="accent"
          showShimmer={true}
          defaultExpanded={true}
        >
          <div className="space-y-1.5 font-mono text-xs">
            <div>[确定性原则] AGENTS.md 第 1.2 条：测试用例推导与预期计算为确定性代码算法，杜绝大模型随机猜测预期。</div>
            <div>[等价类划分] 提取 8 个有效等价类与 6 个无效等价类 (覆盖手机号、身份证、席别)</div>
            <div>[边界值分析] 针对 DeltaTime 计算离点 (23h59m)、上点 (24h00m)、内点 (12h00m) 与 48h 阶梯下界</div>
            <div>[判定表驱动] 笛卡尔积化简 16 种乘车组合规则至 4 组最小无关决策桩</div>
            <div>[状态转换] 验证客票生命周期图 (DRAFT -&gt; TO_PAY -&gt; PAID -&gt; REFUNDED) 全转换分支</div>
            <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
              [推导透明度] 每一条生成的用例均携带完整的形式化推导依据链，供答辩与回归追溯。
            </div>
          </div>
        </ThinkingBlock>
      </section>

      {/* 四种黑盒设计方法筛选选项卡 */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-hairline bg-surface-card text-xs">
        <div className="flex items-center gap-2 overflow-x-auto">
          <SlidersHorizontal className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
          <span className="font-serif font-medium text-ink shrink-0">设计方法:</span>

          {[
            { code: "ALL", label: "全部", count: TEST_CASES.length },
            { code: "EP", label: "等价类划分", count: 2 },
            { code: "BVA", label: "边界值分析", count: 1 },
            { code: "DT", label: "判定表法", count: 1 },
            { code: "ST", label: "状态转换", count: 1 },
          ].map((tab) => {
            const isSelected = selectedMethod === tab.code;
            return (
              <button
                key={tab.code}
                type="button"
                onClick={() => setSelectedMethod(tab.code as BlackBoxMethod)}
                aria-pressed={isSelected}
                className={cn(
                  "px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 shrink-0",
                  isSelected
                    ? "bg-primary text-white font-semibold shadow-xs"
                    : "bg-surface text-muted hover:text-ink hover:bg-surface-strong border border-hairline/60"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "text-[10px] font-mono px-1.5 py-0.2 rounded-full",
                    isSelected ? "bg-white/20 text-white" : "bg-surface-card text-muted"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-muted font-mono hidden md:flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
          <span>推导链: 需求 → 约束 → 方法 → 边界/类 → 输入 → 预期</span>
        </div>
      </div>

      {/* 测试用例列表与推导依据链展示区 */}
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-hairline">
          <div className="flex items-center gap-2">
            <GitFork className="w-4 h-4 text-primary" aria-hidden="true" />
            <h2 className="font-serif font-medium text-base text-ink">
              确定性推导用例与依据链 ({filteredCases.length})
            </h2>
          </div>
          <span className="text-xs text-muted font-mono">
            可追溯性达成度 100%
          </span>
        </div>

        <div className="space-y-3.5">
          {filteredCases.map((tc) => {
            const isExpanded = !!expandedCases[tc.id];
            return (
              <div
                key={tc.id}
                className="rounded-xl border border-hairline bg-surface-card overflow-hidden transition-all duration-200 hover:border-hairline/80 shadow-2xs"
              >
                {/* 用例标题栏与触发器 */}
                <button
                  type="button"
                  onClick={() => toggleCase(tc.id)}
                  aria-expanded={isExpanded}
                  aria-controls={`case-chain-${tc.id}`}
                  className="w-full text-left p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="p-1 rounded text-muted hover:text-ink">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      )}
                    </span>

                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-sm bg-surface text-ink border border-hairline shrink-0">
                      {tc.id}
                    </span>

                    <span className="font-serif font-medium text-sm text-ink truncate">
                      {tc.title}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                    <span className="text-[11px] font-sans px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-medium">
                      {tc.methodLabel}
                    </span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-surface text-muted border border-hairline">
                      {tc.chain.reqCode}
                    </span>
                  </div>
                </button>

                {/* 展开的推导依据链与 Oracle 契约详情 */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      id={`case-chain-${tc.id}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="border-t border-hairline bg-canvas/60 p-5 space-y-4"
                    >
                      {/* 1. 全透明推导链面包屑步进条 */}
                      <div>
                        <div className="text-[11px] font-serif font-semibold text-muted uppercase tracking-wider mb-2 flex items-center gap-1.5">
                          <GitFork className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                          <span>透明推导依据链 (Derivation Chain)</span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-5 gap-2 p-3 rounded-lg bg-surface border border-hairline text-xs font-mono">
                          <div className="space-y-0.5">
                            <span className="text-[10px] text-muted block">1. 业务需求</span>
                            <span className="text-ink font-semibold">{tc.chain.reqCode}</span>
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-[10px] text-muted block">2. 约束模型</span>
                            <span className="text-ink font-semibold">{tc.chain.constraintId}</span>
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-[10px] text-muted block">3. 黑盒方法</span>
                            <span className="text-primary font-semibold">{tc.chain.method}</span>
                          </div>
                          <div className="space-y-0.5 md:col-span-2">
                            <span className="text-[10px] text-muted block">4. 边界/等价类划分点</span>
                            <span className="text-ink">{tc.chain.boundaryOrClass}</span>
                          </div>
                        </div>
                      </div>

                      {/* 2. 输入载荷与 Oracle 预期两栏 */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* 输入报文 */}
                        <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2">
                          <div className="flex items-center justify-between text-xs font-serif font-semibold text-ink">
                            <div className="flex items-center gap-1.5">
                              <Code2 className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                              <span>5. 确定性输入参数 (Input Payload)</span>
                            </div>
                            <span className="text-[10px] font-mono text-muted">JSON / HTTP</span>
                          </div>
                          <pre className="font-mono text-[11px] text-body bg-canvas p-2.5 rounded border border-hairline/80 overflow-x-auto">
                            {JSON.stringify(tc.chain.inputPayload, null, 2)}
                          </pre>
                        </div>

                        {/* Oracle 预期与断言规则 */}
                        <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2">
                          <div className="flex items-center justify-between text-xs font-serif font-semibold text-ink">
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
                              <span>6. Oracle 判定预期 (ADR-005 契约)</span>
                            </div>
                            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                              PASS 准则
                            </span>
                          </div>

                          <div className="p-2.5 rounded bg-canvas border border-hairline/80 space-y-1.5 text-xs font-mono">
                            <div className="flex items-center justify-between">
                              <span className="text-muted">HTTP 状态码:</span>
                              <span className="text-ink font-semibold">{tc.chain.expectedOracle.status}</span>
                            </div>
                            {tc.chain.expectedOracle.feeRate && (
                              <div className="flex items-center justify-between">
                                <span className="text-muted">手续费率:</span>
                                <span className="text-ink font-semibold">{tc.chain.expectedOracle.feeRate}</span>
                              </div>
                            )}
                            {tc.chain.expectedOracle.feeAmount && (
                              <div className="flex items-center justify-between">
                                <span className="text-muted">手续费金额:</span>
                                <span className="text-ink font-semibold">{tc.chain.expectedOracle.feeAmount}</span>
                              </div>
                            )}
                            {tc.chain.expectedOracle.stateTransition && (
                              <div className="flex items-center justify-between">
                                <span className="text-muted">状态转移:</span>
                                <span className="text-ink font-semibold">{tc.chain.expectedOracle.stateTransition}</span>
                              </div>
                            )}
                            <div className="pt-1.5 border-t border-hairline text-body text-[11px]">
                              断言: {tc.chain.expectedOracle.assertion}
                            </div>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
