// Execution and Verdict Page (执行与判定)
// Refactored to Claude / Anthropic Editorial Standard

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Play,
  RotateCcw,
  ExternalLink,
  Shield,
  Layers,
  Monitor,
  GripVertical,
  Clock,
  Terminal,
  Cpu,
  Database,
  StepForward,
  Flame,
  AlertTriangle,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import { ProcessBlock, SummaryBar, ThinkingText } from "@/components/status";
import { type VerdictCode } from "@/design-tokens/tokens";
import { cn } from "@/lib/utils";

interface ExecutionCase {
  id: string;
  title: string;
  status: VerdictCode;
  durationMs: number;
  assertionSnippet: string;
  expected: string;
  actual: string;
  detailHint?: string;
  httpLog?: {
    method: "GET" | "POST" | "PUT";
    url: string;
    statusCode: number;
  };
}

export const ExecutionPage: React.FC = () => {
  // 分栏比例状态（默认左侧 42%，右侧 58%）
  const [leftRatio, setLeftRatio] = useState<number>(42);
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // 靶场可控时钟与故障开关模拟状态
  const [virtualTime, setVirtualTime] = useState<string>("2026-10-29 14:30:00");
  const [faultSwitches, setFaultSwitches] = useState<{ [key: string]: boolean }>({
    "F-01": false, // 身份证格式放行
    "F-02": true, // 退票手续费率归零 (预埋激活，验证 FAIL 检出)
    "F-03": false, // 超时未取消订单
    "F-04": false, // 并发退票超卖
  });

  const toggleFault = (key: string) => {
    setFaultSwitches((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const newRatio = Math.round((offsetX / rect.width) * 100);
    if (newRatio >= 28 && newRatio <= 72) {
      setLeftRatio(newRatio);
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    isDraggingRef.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const handleDragStart = () => {
    isDraggingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      setLeftRatio((prev) => Math.max(28, prev - 2));
    } else if (e.key === "ArrowRight") {
      setLeftRatio((prev) => Math.min(72, prev + 2));
    }
  };

  // 运行统计与用例流
  const summaryCounts: Record<VerdictCode, number> = {
    PASS: 20,
    FAIL: 2,
    ERROR: 1,
    BLOCKED: 1,
    INCONCLUSIVE: 0,
    SKIPPED: 0,
  };

  const executionCases: ExecutionCase[] = [
    {
      id: "TC-RFD-003",
      title: "发车前不足24小时退票手续费率核验 (DeltaTime = 23h59m)",
      status: "FAIL",
      durationMs: 382,
      expected: "refund_fee_rate == 0.20 且 fee_amount == ¥37.30",
      actual: "refund_fee_rate == 0.00 且 fee_amount == ¥0.00",
      assertionSnippet:
        "AssertionError: 预期扣除 20% 手续费 (¥37.30)，靶场实际退款扣除 ¥0.00。命中预埋已知缺陷 F-02！",
      detailHint: "推导源: REQ-RFD-03 -> CN-014 -> 边界值分析 (离点 23h59m)",
      httpLog: {
        method: "POST",
        url: "/api/tickets/TK-20261029-001/refund",
        statusCode: 200,
      },
    },
    {
      id: "TC-ORD-001",
      title: "有效二代身份证正常购票流程",
      status: "PASS",
      durationMs: 145,
      expected: "HTTP 200, 生成订单, 余票扣减 1",
      actual: "HTTP 200, 订单号 ORD-20261029-001, 余票扣减 1",
      assertionSnippet: "断言全部通过：乘车人实名核验完成，票池锁定一致。",
      httpLog: {
        method: "POST",
        url: "/api/orders/create",
        statusCode: 200,
      },
    },
    {
      id: "TC-PAY-004",
      title: "待支付订单 15 分钟超时未支付状态机流转",
      status: "PASS",
      durationMs: 210,
      expected: "状态流转为 CANCELLED，释放锁定席位",
      actual: "状态流转为 CANCELLED，席位恢复票池",
      assertionSnippet: "断言通过：可控时钟步进 901 秒后，订单被自动取消归还库存。",
      httpLog: {
        method: "GET",
        url: "/api/orders/ORD-20261029-8801",
        statusCode: 200,
      },
    },
    {
      id: "TC-ENV-001",
      title: "靶场数据库连接池高负载超时",
      status: "ERROR",
      durationMs: 2500,
      expected: "响应时间 < 500ms",
      actual: "Timeout: 504 Gateway Timeout (连接池耗尽)",
      assertionSnippet:
        "环境故障判定：靶场服务响应超时 (504)，根据 ADR-005 明确划分为 ERROR，绝不误计为业务缺陷。",
      httpLog: {
        method: "GET",
        url: "/api/health/db",
        statusCode: 504,
      },
    },
    {
      id: "TC-PRE-002",
      title: "乘车人黑名单未解封前置条件拦截",
      status: "BLOCKED",
      durationMs: 45,
      expected: "前置条件：乘车人信用等级合格",
      actual: "前置拦截：乘车人处于限乘限制状态 (CREDIT_BLOCKED)",
      assertionSnippet: "前置条件不满足：测试用例依赖的前序账户状态未通过，判定为 BLOCKED。",
    },
  ];

  const [isRegressing, setIsRegressing] = useState(false);

  const handleStartRegression = () => {
    setIsRegressing(true);
    setTimeout(() => {
      setIsRegressing(false);
    }, 3600);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="执行与判定"
        description="运行确定性测试执行器，严格依据 ADR-005 输出六类判定结论，并与右侧 TrainLab 靶场同屏联动演示。"
        tag="M2 证据判定引擎"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartRegression}
              disabled={isRegressing}
              aria-label="单步步进执行"
              className="h-9 px-3.5 rounded-md border border-hairline bg-surface text-ink text-xs font-medium hover:bg-surface-strong transition-all flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-60"
            >
              <StepForward className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
              <span>单步步进</span>
            </button>
            <button
              type="button"
              onClick={handleStartRegression}
              disabled={isRegressing}
              aria-label="启动全量自动化回归"
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-white text-xs font-medium transition-all flex items-center gap-1.5 active:scale-[0.98] shadow-xs disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isRegressing ? "靶场回归执行中..." : "全量回归执行 (24)"}</span>
            </button>
          </div>
        }
      />

      {/* 陶土色品牌微光常驻执行横幅 (Terracotta Accent Shimmer) */}
      <div className="p-3.5 px-4 rounded-xl border border-hairline bg-surface-card flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 claude-thinking-dot" aria-hidden="true" />
          <ThinkingText variant="accent" className="font-serif">
            {isRegressing
              ? "正在向被测靶场 TrainLab (:8100) 下发测试用例并依据 ADR-005 实时捕获断言证据..."
              : "自动化执行引擎处于就绪状态 · 与右侧 TrainLab 靶场同屏实时双向联动已打通"}
          </ThinkingText>
        </div>
        <div className="flex items-center gap-2 text-muted font-mono text-[11px] shrink-0">
          <span>时钟步进驱动: {virtualTime}</span>
          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold">
            实时捕获
          </span>
        </div>
      </div>

      {/* 顶部六类判定结论轻量横栏 */}
      <VerdictLegend variant="bar" />

      {/* 双栏联动演示容器（< 1280px 时上下排列，>= 1280px 42%:58% 且可拖拽） */}
      <div
        ref={containerRef}
        className="flex flex-col xl:flex-row gap-0 min-h-[640px] rounded-xl border border-hairline bg-surface-card overflow-hidden shadow-2xs"
      >
        {/* 左侧分栏：执行流水与 Oracle 判定结果列表 */}
        <section
          aria-label="执行流水与判定结果列表"
          style={{ flexBasis: `${leftRatio}%` }}
          className="p-5 sm:p-6 flex flex-col justify-between overflow-y-auto bg-surface-card shrink-0 space-y-4"
        >
          <div className="contents xl:block" style={{ width: "100%" }}>
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-hairline mb-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h2 className="font-serif font-medium text-base text-ink">
                    执行队列与 Oracle 判定
                  </h2>
                </div>
                <span className="text-xs font-mono text-muted tabular-nums">
                  24 / 24 已完成
                </span>
              </div>

              {/* 实时分布汇总条 */}
              <div className="mb-4">
                <SummaryBar results={summaryCounts} />
              </div>
            </div>

            {/* 执行结果列表 */}
            <div className="space-y-3 mt-3">
              {executionCases.map((ec) => (
                <ProcessBlock
                  key={ec.id}
                  title={`${ec.id} · ${ec.title}`}
                  icon={ec.status === "ERROR" ? Database : ec.status === "BLOCKED" ? AlertTriangle : ec.id.includes("PAY") ? Cpu : Terminal}
                  status={ec.status}
                  defaultExpanded={ec.status === "FAIL"}
                >
                  <div className="space-y-2 font-mono text-xs">
                    {/* 错误断言高亮 */}
                    {ec.status === "FAIL" ? (
                      <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-800 dark:text-rose-300">
                        <div className="font-semibold">{ec.assertionSnippet}</div>
                        <div className="text-[11px] mt-1 text-muted">
                          [预期] {ec.expected}
                          <br />
                          [实际] {ec.actual}
                        </div>
                      </div>
                    ) : (
                      <div className="text-body">{ec.assertionSnippet}</div>
                    )}

                    {ec.httpLog && (
                      <div className="flex items-center justify-between text-[11px] text-muted pt-1 border-t border-hairline/60">
                        <span>
                          {ec.httpLog.method} {ec.httpLog.url}
                        </span>
                        <span className="font-semibold">{ec.httpLog.statusCode}</span>
                      </div>
                    )}

                    {ec.detailHint && (
                      <div className="text-[10px] text-muted font-sans">
                        {ec.detailHint}
                      </div>
                    )}
                  </div>
                </ProcessBlock>
              ))}
            </div>
          </div>
        </section>

        {/* 可拖动分隔条（DESIGN.md: 中间分隔条可拖动，仅在 >= 1280px 大屏显示） */}
        <div
          role="separator"
          tabIndex={0}
          aria-valuenow={leftRatio}
          aria-valuemin={28}
          aria-valuemax={72}
          aria-label="拖动调整执行列表与靶场视口宽度比例"
          onMouseDown={handleDragStart}
          onKeyDown={handleKeyDown}
          className="hidden xl:flex w-2.5 items-center justify-center bg-hairline/40 hover:bg-accent/40 active:bg-accent cursor-col-resize select-none transition-colors group"
          title="左右拖动以调节分栏比例"
        >
          <GripVertical
            className="w-3.5 h-3.5 text-muted group-hover:text-ink transition-colors"
            aria-hidden="true"
          />
        </div>

        {/* 右侧分栏：嵌入的被测系统 TrainLab 画面与靶场控制台 */}
        <section
          aria-label="TrainLab 靶场同屏嵌入视口"
          className="flex-1 p-5 sm:p-6 flex flex-col justify-between bg-canvas border-t xl:border-t-0 xl:border-l border-hairline space-y-5"
        >
          <div className="space-y-4">
            {/* 模拟浏览器顶栏（macOS 拟真视口窗口） */}
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <div className="flex items-center gap-2">
                {/* 拟真三色窗口控制圆点 */}
                <div className="flex items-center gap-1.5 pr-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400 dark:bg-rose-600 inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 dark:bg-amber-600 inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 dark:bg-emerald-600 inline-block" />
                </div>
                <Monitor className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
                <h2 className="font-serif font-medium text-sm text-ink">
                  被测系统同屏演示（TrainLab 靶场）
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-sm bg-emerald-500/10 text-[#2e7346] dark:text-[#86d19f] border border-emerald-500/20">
                  :8100 靶场在线
                </span>
                <button
                  type="button"
                  aria-label="在新窗口打开 TrainLab 靶场"
                  onClick={() => window.open("http://127.0.0.1:8100/trainlab", "_blank")}
                  className="p-1 rounded text-muted hover:text-ink hover:bg-surface transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* 拟真地址栏 */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface border border-hairline text-xs font-mono text-muted">
              <Shield className="w-3.5 h-3.5 text-[#2e7346] dark:text-[#86d19f] shrink-0" aria-hidden="true" />
              <span className="truncate flex-1 text-ink">http://127.0.0.1:8100/trainlab/tickets</span>
            </div>

            {/* 靶场核心控制区：可控时钟 + 故障开关 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* 1. 可控虚拟时钟面板 */}
              <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-serif font-medium text-ink">
                    <Clock className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>靶场可控时钟</span>
                  </div>
                  <span className="font-mono text-[10px] text-muted">Clock Driver</span>
                </div>

                <div className="p-2 rounded bg-canvas border border-hairline font-mono text-xs text-ink flex items-center justify-between">
                  <span>{virtualTime}</span>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-sans">受控冻结</span>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setVirtualTime("2026-10-29 14:45:00")}
                    className="flex-1 py-1 px-2 rounded bg-canvas hover:bg-surface-strong border border-hairline text-[11px] font-mono text-muted hover:text-ink transition-colors"
                  >
                    +15m 超时
                  </button>
                  <button
                    type="button"
                    onClick={() => setVirtualTime("2026-10-30 14:30:00")}
                    className="flex-1 py-1 px-2 rounded bg-canvas hover:bg-surface-strong border border-hairline text-[11px] font-mono text-muted hover:text-ink transition-colors"
                  >
                    +24h 阶梯
                  </button>
                  <button
                    type="button"
                    onClick={() => setVirtualTime("2026-10-29 14:30:00")}
                    aria-label="重置虚拟时钟"
                    className="p-1 rounded bg-canvas hover:bg-surface-strong border border-hairline text-muted hover:text-ink transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* 2. 预埋故障开关面板 */}
              <div className="p-3.5 rounded-lg bg-surface border border-hairline space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-serif font-medium text-ink">
                    <Flame className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                    <span>预埋缺陷开关 (6处)</span>
                  </div>
                  <span className="font-mono text-[10px] text-muted">Fault Injection</span>
                </div>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => toggleFault("F-02")}
                    className={cn(
                      "w-full text-left p-1.5 px-2 rounded border text-[11px] font-mono flex items-center justify-between transition-colors",
                      faultSwitches["F-02"]
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300"
                        : "bg-canvas border-hairline text-muted"
                    )}
                  >
                    <span>F-02: 退票手续费率强制归零</span>
                    <span className="font-sans font-semibold">
                      {faultSwitches["F-02"] ? "已激活(缺陷)" : "关闭"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFault("F-01")}
                    className={cn(
                      "w-full text-left p-1.5 px-2 rounded border text-[11px] font-mono flex items-center justify-between transition-colors",
                      faultSwitches["F-01"]
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300"
                        : "bg-canvas border-hairline text-muted"
                    )}
                  >
                    <span>F-01: 身份证校验逻辑越过</span>
                    <span className="font-sans font-semibold">
                      {faultSwitches["F-01"] ? "已激活(缺陷)" : "关闭"}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* 拟真客票靶场页面内容卡片 */}
            <div className="p-4 rounded-xl bg-surface border border-hairline space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-hairline">
                <div className="font-serif font-medium text-sm text-ink">
                  车次车票实时预订视图 (G101 次)
                </div>
                <span className="font-mono text-xs text-muted">
                  北京南 08:00 ──&gt; 上海虹桥 13:18
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono">
                <div className="p-2 rounded bg-canvas border border-hairline">
                  <div className="text-muted text-[10px]">二等座</div>
                  <div className="text-ink font-semibold mt-0.5">余 42 张</div>
                  <div className="text-primary text-[11px]">¥553.00</div>
                </div>
                <div className="p-2 rounded bg-canvas border border-hairline">
                  <div className="text-muted text-[10px]">一等座</div>
                  <div className="text-ink font-semibold mt-0.5">余 12 张</div>
                  <div className="text-primary text-[11px]">¥933.00</div>
                </div>
                <div className="p-2 rounded bg-canvas border border-hairline">
                  <div className="text-muted text-[10px]">商务座</div>
                  <div className="text-ink font-semibold mt-0.5">余 3 张</div>
                  <div className="text-primary text-[11px]">¥1748.00</div>
                </div>
              </div>

              {/* 乘车人出票状态卡 */}
              <div className="p-3 rounded-lg bg-canvas border border-hairline text-xs space-y-1.5 font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-muted">乘车人: 张伟 (110101199003072379)</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-[#2e7346] dark:text-[#86d19f] text-[10px] font-sans font-medium">
                    已出票 · TK-20261029-001
                  </span>
                </div>
                <div className="text-muted text-[11px]">
                  席位: 03 车 12A 号 (二等座) · 票价: ¥186.50
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-muted font-sans p-3 rounded-lg bg-surface border border-hairline leading-relaxed">
            答辩联动提示：左侧测试用例执行时，将通过 HTTP / WebSocket 实时驱动右侧 TrainLab 靶场页面变动，并在毫秒级回显断言判定。
          </div>
        </section>
      </div>
    </div>
  );
};
