import React from "react";
import {
  DerivedCase,
  BvaDerivation,
  EcpDerivation,
  DtDerivation,
  StDerivation,
} from "@/api/cases";
import { type DecisionTable } from "@/api/models";
import { MethodBadge } from "./MethodBadge";
import {
  GitFork,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Fingerprint,
  Layers,
  FileCheck2,
  SlidersHorizontal,
  Table,
  GitCommitHorizontal,
  Zap,
  RefreshCw,
} from "lucide-react";

interface TestCaseDetailProps {
  derivedCase: DerivedCase | null;
  decisionTables?: DecisionTable[];
  snapshotError?: string | null;
  onRetrySnapshot?: () => void;
  className?: string;
}

export const TestCaseDetail: React.FC<TestCaseDetailProps> = ({
  derivedCase,
  decisionTables = [],
  snapshotError = null,
  onRetrySnapshot,
  className = "",
}) => {
  if (!derivedCase) {
    return (
      <div className={`p-8 text-center text-muted border border-hairline rounded-xl bg-surface-card ${className}`}>
        <GitFork className="w-8 h-8 mx-auto mb-2 opacity-40 text-muted" aria-hidden="true" />
        <p className="text-xs">请在左侧列表中选择一条测试用例，查看其完整的推导依据与 Oracle 预期断言。</p>
      </div>
    );
  }

  const { test_case, outcome } = derivedCase;
  const isEcp = test_case.method === "ECP";
  const isBva = test_case.method === "BVA";
  const isDt = test_case.method === "DT";
  const isSt = test_case.method === "ST";

  // 解析 ECP 推导依据
  const ecpDerivation = isEcp ? (test_case.derivation as unknown as EcpDerivation) : null;
  // 解析 BVA 推导依据
  const bvaDerivation = isBva ? (test_case.derivation as unknown as BvaDerivation) : null;
  // 解析 DT 推导依据（SPEC-006）
  const rawDt = isDt ? (test_case.derivation as unknown as Partial<DtDerivation>) : null;
  const dtDerivation =
    rawDt && typeof rawDt.rule === "string" && rawDt.conditions && typeof rawDt.conditions === "object"
      ? (rawDt as DtDerivation)
      : null;
  // 解析 ST 推导依据（SPEC-005）
  const rawSt = isSt ? (test_case.derivation as unknown as Partial<StDerivation>) : null;
  const stDerivation =
    rawSt && typeof rawSt.state === "string" && typeof rawSt.event === "string"
      ? (rawSt as StDerivation)
      : null;

  // 从基线快照中查找当前判定表定义，用于映射条件编号 -> 条件文字 (conditions[].text)
  const matchedDecisionTable = isDt
    ? decisionTables.find((dt) => dt.id === test_case.constraint) ?? null
    : null;
  const dtConditionTextMap = new Map<string, string>(
    (matchedDecisionTable?.conditions ?? []).map((cond) => [cond.id, cond.text])
  );

  return (
    <div className={`space-y-5 rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 shadow-xs ${className}`}>
      {/* 头部：用例编号、方法与关联基线 */}
      <div className="pb-4 border-b border-hairline flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-sm text-ink">{test_case.id}</span>
            <MethodBadge method={test_case.method} />
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-sm bg-surface text-muted border border-hairline flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-primary" aria-hidden="true" />
              <span>基线: {test_case.baseline}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted font-mono flex-wrap">
            <span>约束目标: <strong className="text-ink font-semibold">{test_case.constraint}</strong></span>
            <span>·</span>
            <div className="flex items-center gap-1">
              <span>关联需求:</span>
              {test_case.requirements.map((req) => (
                <span
                  key={req}
                  className="px-1.5 py-0.5 rounded-sm bg-surface-strong text-ink font-mono text-[10px] border border-hairline"
                >
                  {req}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="text-right">
          <span className="text-[11px] text-muted font-mono block">推导指纹 (SHA-256)</span>
          <span className="text-xs font-mono font-semibold text-ink flex items-center gap-1 justify-end">
            <Fingerprint className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            {test_case.derivation_key}
          </span>
        </div>
      </div>

      {/* 1. 推导链路径图解 (Derivation Chain Visualization) */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
          <GitFork className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
          <span>确定性推导链条 (Traceability Chain)</span>
        </div>
        <div className="p-3 rounded-lg border border-hairline bg-canvas/60 overflow-x-auto text-[11px] font-mono">
          <div className="flex items-center gap-2 min-w-max text-muted">
            <div className="flex items-center gap-1 px-2 py-1 rounded bg-surface border border-hairline text-ink">
              <FileCheck2 className="w-3 h-3 text-primary" aria-hidden="true" />
              <span>需求 {test_case.requirements.join(", ")}</span>
            </div>
            <ArrowRight className="w-3 h-3 shrink-0 text-muted" aria-hidden="true" />

            <div className="flex items-center gap-1 px-2 py-1 rounded bg-surface border border-hairline text-ink">
              <Layers className="w-3 h-3 text-primary" aria-hidden="true" />
              <span>约束 {test_case.constraint}</span>
            </div>
            <ArrowRight className="w-3 h-3 shrink-0 text-muted" aria-hidden="true" />

            <div className="flex items-center gap-1 px-2 py-1 rounded bg-surface border border-hairline text-ink">
              <SlidersHorizontal className="w-3 h-3 text-primary" aria-hidden="true" />
              <span>方法 {test_case.method}</span>
            </div>
            <ArrowRight className="w-3 h-3 shrink-0 text-muted" aria-hidden="true" />

            <div className="flex items-center gap-1 px-2 py-1 rounded bg-surface border border-hairline text-ink">
              <span>
                {isEcp && ecpDerivation ? `划分 [${ecpDerivation.class}]` : ""}
                {isBva && bvaDerivation ? `边界值 [${bvaDerivation.value ?? Object.values(test_case.inputs).join(",")}]` : ""}
                {isDt && dtDerivation ? `规则 ${dtDerivation.rule}` : ""}
                {isSt && stDerivation
                  ? `${stDerivation.kind === "illegal_event" ? "非法事件" : "迁移"} [${stDerivation.state} -> ${stDerivation.event}]`
                  : ""}
                {!isEcp && !isBva && !(isDt && dtDerivation) && !(isSt && stDerivation)
                  ? "推导规则"
                  : ""}
              </span>
            </div>
            <ArrowRight className="w-3 h-3 shrink-0 text-muted" aria-hidden="true" />

            <div className="flex items-center gap-1 px-2 py-1 rounded bg-surface border border-hairline text-ink font-semibold">
              <span>预期 {outcome.id}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 推导依据核心解读 (Derivation Rationale) */}
      <div className="space-y-2">
        <h4 className="text-xs font-serif font-semibold text-ink">
          推导依据解读 (Derivation Rationale)
        </h4>

        {/* 等价类划分 (ECP) */}
        {isEcp && ecpDerivation && (
          <div className="p-3.5 rounded-lg border border-hairline bg-surface space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-muted block text-[11px] mb-0.5">等价类划分名称:</span>
                <span className="font-mono font-semibold text-ink text-xs px-2 py-0.5 rounded bg-canvas border border-hairline">
                  {ecpDerivation.class}
                </span>
              </div>
              <div>
                <span className="text-muted block text-[11px] mb-0.5">划分类属性质:</span>
                <span className={`inline-flex items-center gap-1 font-medium text-xs ${ecpDerivation.valid ? "text-sky-700 dark:text-sky-300" : "text-amber-700 dark:text-amber-300"}`}>
                  {ecpDerivation.valid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>有效等价类（检验合法正常业务处理流程）</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>无效等价类（检验越界或非法参数的防御阻断）</span>
                    </>
                  )}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              依据 SPEC-002 §4：在有效划分中选取正向代表值，无效划分中选取越界反向代表值，实现单缺陷等价类覆盖。
            </p>
          </div>
        )}

        {/* 边界值分析 (BVA) */}
        {isBva && bvaDerivation && (
          <div className="p-3.5 rounded-lg border border-hairline bg-surface space-y-2.5">
            <div className="text-xs">
              <span className="text-muted block text-[11px] mb-0.5">确定性边界测试取值:</span>
              <span className="font-mono font-bold text-sm text-ink px-2 py-0.5 rounded bg-canvas border border-hairline">
                {String(bvaDerivation.value ?? Object.values(test_case.inputs).join(", "))}
              </span>
            </div>

            {Array.isArray(bvaDerivation.sources) && bvaDerivation.sources.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] text-muted font-medium block">边界点步长偏移推导明细 (Sources):</span>
                <div className="space-y-1">
                  {bvaDerivation.sources.map((src, i) => {
                    let offsetExplain = "边界点本身 (分界点原点)";
                    if (src.offset < 0) offsetExplain = `边界点 ${src.boundary} 减 ${Math.abs(src.offset)} 个步长 (左邻测试点)`;
                    else if (src.offset > 0) offsetExplain = `边界点 ${src.boundary} 加 ${src.offset} 个步长 (右邻测试点)`;

                    return (
                      <div
                        key={i}
                        className="flex items-center justify-between text-xs font-mono p-2 rounded bg-canvas border border-hairline"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-surface border border-hairline font-semibold text-ink text-[11px]">
                            {`边界点: ${src.boundary}`}
                          </span>
                          <span className="text-muted">
                            {`offset: ${src.offset > 0 ? `+${src.offset}` : src.offset}`}
                          </span>
                        </div>
                        <span className="text-muted text-[11px] font-sans">
                          {offsetExplain}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="text-[11px] text-muted leading-relaxed">
              依据 SPEC-002 §5：在分界点及两侧网格点取点；落在变量 bounds 以外的点予以过滤，同值点保留所有来源合并记录。
            </p>
          </div>
        )}

        {/* 判定表 (DT) */}
        {isDt && dtDerivation && (
          <div className="p-3.5 rounded-lg border border-hairline bg-surface space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-muted text-[11px] mr-2">命中判定规则:</span>
                <span className="font-mono font-bold text-ink px-2 py-0.5 rounded bg-canvas border border-hairline">
                  {dtDerivation.rule}
                </span>
              </div>
              <span className="text-[11px] font-mono text-muted">
                来源判定表: <strong className="text-ink">{test_case.constraint}</strong>
              </span>
            </div>

            {snapshotError && (
              <div
                role="alert"
                className="p-2.5 rounded-md border border-hairline bg-canvas flex flex-wrap items-center justify-between gap-2 text-xs text-[#a1202d] dark:text-[#ff9b9b]"
              >
                <span>
                  基线快照加载失败（{snapshotError}），暂无法显示条件文字说明。
                </span>
                {onRetrySnapshot && (
                  <button
                    type="button"
                    onClick={onRetrySnapshot}
                    className="h-7 px-2.5 rounded border border-hairline bg-surface text-ink text-[11px] font-medium hover:bg-surface-strong inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>重试加载条件说明</span>
                  </button>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <span className="text-[11px] text-muted font-medium block">
                规则条件文字与选定取值 (SPEC-006 §5–6):
              </span>
              <div className="rounded border border-hairline overflow-hidden bg-canvas">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1.5 px-2.5 font-mono font-medium">条件编号</th>
                      <th className="py-1.5 px-2.5 font-medium">条件说明文字</th>
                      <th className="py-1.5 px-2.5 font-mono font-medium">选定取值</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {Object.entries(dtDerivation.conditions).map(([condId, condVal]) => {
                      const condText = dtConditionTextMap.get(condId);
                      return (
                        <tr key={condId}>
                          <td className="py-1.5 px-2.5 font-mono font-semibold text-ink whitespace-nowrap">
                            {condId}
                          </td>
                          <td className="py-1.5 px-2.5 text-body">
                            {condText ?? (
                              <span className="text-muted italic">
                                {snapshotError ? "条件文字待重试加载" : "快照未提供该条件说明"}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono font-semibold text-ink whitespace-nowrap">
                            <span className="px-1.5 py-0.5 rounded bg-surface border border-hairline">
                              {condVal}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {Object.keys(dtDerivation.conditions).length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-2 px-2.5 text-center text-muted text-[11px]">
                          该规则未指定条件组合
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-[11px] text-muted leading-relaxed">
              依据 SPEC-006 §4.1：剔除不可行条件组合后，为每条判定规则选取首个可行点，无关条件不写入条件组合。
            </p>
          </div>
        )}

        {/* 状态转换 (ST) */}
        {isSt && stDerivation && (
          <div className="p-3.5 rounded-lg border border-hairline bg-surface space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-hairline bg-canvas text-[11px] font-medium text-ink">
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>
                    {stDerivation.kind === "illegal_event"
                      ? "非法状态-事件组合 (Illegal Event)"
                      : "有效状态迁移 (Valid Transition)"}
                  </span>
                </span>
                {stDerivation.transition && (
                  <span className="font-mono text-[11px] text-muted">
                    迁移编号: <strong className="text-ink">{stDerivation.transition}</strong>
                  </span>
                )}
              </div>
              <span className="text-[11px] font-mono text-muted">
                状态机: <strong className="text-ink">{test_case.constraint}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded-md border border-hairline bg-canvas space-y-1">
                <span className="text-[11px] text-muted block">前置状态 (State / Precondition):</span>
                <div className="font-mono font-semibold text-ink">{stDerivation.state}</div>
                {test_case.preconditions.length > 0 && (
                  <div className="text-[11px] font-mono text-muted">
                    完整规约: {test_case.preconditions.join("；")}
                  </div>
                )}
              </div>
              <div className="p-2.5 rounded-md border border-hairline bg-canvas space-y-1">
                <span className="text-[11px] text-muted block">施加事件 (Event):</span>
                <div className="inline-flex items-center gap-1.5 font-mono font-semibold text-ink">
                  <Zap className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                  <span>{stDerivation.event}</span>
                </div>
              </div>
            </div>

            {stDerivation.refines && stDerivation.refines.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap text-xs">
                <span className="text-[11px] text-muted">非法事件专门依据需求:</span>
                {stDerivation.refines.map((reqId) => (
                  <span
                    key={reqId}
                    className="px-1.5 py-0.5 rounded bg-canvas border border-hairline font-mono text-[11px] text-ink"
                  >
                    {reqId}
                  </span>
                ))}
              </div>
            )}

            <p className="text-[11px] text-muted leading-relaxed">
              依据 SPEC-005 §3：覆盖状态机每条有效迁移及状态—事件表中未定义的非法事件；施加事件由执行适配层读取 derivation.event。
            </p>
          </div>
        )}

        {/* 未知或降级方法推导 */}
        {!isEcp && !isBva && !(isDt && dtDerivation) && !(isSt && stDerivation) && (
          <div className="p-3 rounded-lg border border-hairline bg-code-surface text-xs font-mono text-on-code">
            <pre className="whitespace-pre-wrap text-[11px] leading-relaxed">
              {JSON.stringify(test_case.derivation, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* 3. 被测输入与前置条件 (Inputs & Preconditions) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 输入字段 */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <Table className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>测试输入字段 (Inputs)</span>
          </div>
          <div className="rounded-lg border border-hairline overflow-hidden bg-surface">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-hairline bg-canvas/50 text-[11px] text-muted">
                  <th className="py-1.5 px-3 font-medium">输入变量标识</th>
                  <th className="py-1.5 px-3 font-medium">规约取值</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {Object.entries(test_case.inputs).map(([k, v]) => (
                  <tr key={k} className="hover:bg-canvas/30">
                    <td className="py-1.5 px-3 text-ink font-semibold">{k}</td>
                    <td className="py-1.5 px-3 text-ink">{String(v)}</td>
                  </tr>
                ))}
                {Object.keys(test_case.inputs).length === 0 && (
                  <tr>
                    <td colSpan={2} className="py-2 px-3 text-muted text-center text-[11px]">
                      {isSt
                        ? "状态转换用例无独立变量输入（施加事件写在 derivation.event）"
                        : isDt
                        ? "判定表条件取值见上方规则条件表（inputs 为空）"
                        : "无单独输入字段定义"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 前置条件 */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>前置条件规约 (Preconditions)</span>
          </div>
          <div className="p-3 rounded-lg border border-hairline bg-surface min-h-[72px] flex items-center">
            {test_case.preconditions && test_case.preconditions.length > 0 ? (
              <ul className="list-disc list-inside space-y-1 text-xs text-ink font-mono">
                {test_case.preconditions.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
            ) : (
              <span className="text-xs text-muted">
                无额外前置条件约束（默认系统初始就绪或依赖单缺陷测试上下文）。
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 4. Oracle 预期结果与断言 (Oracle Assertions) */}
      <div className="space-y-2 pt-2 border-t border-hairline">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <FileCheck2 className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>Oracle 预期断言标准 (Expected Outcome & Assertions)</span>
          </div>
          <span className="font-mono text-xs text-ink font-semibold bg-surface px-2 py-0.5 rounded border border-hairline">
            {outcome.id}
          </span>
        </div>

        <div className="p-3.5 rounded-lg border border-hairline bg-surface space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-muted block text-[11px] mb-0.5">响应处理类型:</span>
              <span className="font-semibold text-ink">
                {outcome.kind === "accept" ? "接受处理 (Accept)" : "拒绝请求 (Reject)"}
              </span>
            </div>
            <div>
              <span className="text-muted block text-[11px] mb-0.5">预期 HTTP 状态码:</span>
              <span className="font-mono font-semibold text-ink">
                {outcome.http_status ?? "—"}
              </span>
            </div>
            <div>
              <span className="text-muted block text-[11px] mb-0.5">预期错误码:</span>
              <span className="font-mono text-xs text-ink">
                {outcome.error_code ?? "无错误码 (SUCCESS)"}
              </span>
            </div>
          </div>

          {/* 结构化机器断言表 */}
          {outcome.assertions && outcome.assertions.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-hairline">
              <span className="text-[11px] text-muted font-medium block">可执行断言规约 (Assertions):</span>
              <div className="rounded border border-hairline overflow-hidden bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface/70 text-[11px] text-muted">
                      <th className="py-1 px-2.5 font-medium">校验目标 (Target)</th>
                      <th className="py-1 px-2.5 font-medium">比较操作符 (Op)</th>
                      <th className="py-1 px-2.5 font-medium">预期表达式 (Expr)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {outcome.assertions.map((ast, i) => (
                      <tr key={i}>
                        <td className="py-1 px-2.5 text-ink font-semibold">{ast.target}</td>
                        <td className="py-1 px-2.5 text-muted">{ast.op}</td>
                        <td className="py-1 px-2.5 text-ink">{ast.expr}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
