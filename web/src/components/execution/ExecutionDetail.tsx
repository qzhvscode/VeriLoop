import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  AlertTriangle,
  Terminal,
  Wrench,
  Clock,
  ShieldCheck,
  Server,
  ChevronDown,
} from "lucide-react";
import { type ExecutionRecord, type Evidence } from "@/api/runs";
import { VerdictBadge } from "@/components/common/VerdictBadge";
import { PendingVerdictBadge } from "./PendingVerdictBadge";

export interface ExecutionDetailProps {
  execution: ExecutionRecord | null;
}

const formatJson = (val: unknown): string => {
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
};

const EvidenceBlock: React.FC<{ evidence: Evidence; defaultExpanded?: boolean }> = ({
  evidence,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <div className="rounded-lg border border-hairline bg-surface/50 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-label={`${expanded ? "折叠" : "展开"}原始通信报文: ${evidence.method} ${evidence.path}`}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-surface-strong/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs font-medium text-ink truncate">
            {evidence.method} {evidence.path}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2 py-0.5 rounded-md border border-hairline bg-surface font-mono text-[11px] text-ink">
            HTTP {evidence.status_code}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </div>
      </button>
      {expanded && (
        <div className="p-3 border-t border-hairline bg-code-surface text-on-code text-[11px] font-mono overflow-x-auto space-y-2.5">
          <div>
            <div className="text-on-code/70 mb-1">Request Payload / Query:</div>
            <pre className="whitespace-pre-wrap break-all leading-relaxed">
              {formatJson(evidence.request)}
            </pre>
          </div>
          <div className="pt-2 border-t border-white/10">
            <div className="text-on-code/70 mb-1">
              Response Body (HTTP {evidence.status_code}):
            </div>
            <pre className="whitespace-pre-wrap break-all leading-relaxed">
              {formatJson(evidence.response)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

const renderCheckResultIcon = (result: "pass" | "fail" | "unknown") => {
  if (result === "pass") {
    return (
      <span className="inline-flex items-center gap-1 text-[#2e7346] dark:text-[#86d19f] font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>pass</span>
      </span>
    );
  }
  if (result === "fail") {
    return (
      <span className="inline-flex items-center gap-1 text-[#a1202d] dark:text-[#ff9b9b] font-semibold">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>fail</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[#1d6683] dark:text-[#86c6e0] font-semibold">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>unknown</span>
    </span>
  );
};

/**
 * 单条用例执行证据与判定详情面板（SPEC-003）
 * - 展示：判定结论与逐项检查（Checks）、准备步骤与变量绑定（Prep）、实际响应观察量与原始 HTTP 证据（Actual）
 * - 当 verdict 为空时渲染「待判定」并提示等待判定函数，绝不推算结论
 */
export const ExecutionDetail: React.FC<ExecutionDetailProps> = ({ execution }) => {
  if (!execution) {
    return (
      <div className="h-full min-h-[360px] flex flex-col items-center justify-center p-8 text-center rounded-xl border border-dashed border-hairline bg-surface/40">
        <Terminal className="w-8 h-8 text-muted mb-3" strokeWidth={1.5} aria-hidden="true" />
        <p className="font-serif text-sm font-semibold text-ink mb-1">
          请选择一条执行记录查看证据
        </p>
        <p className="text-xs text-muted max-w-sm leading-relaxed">
          点击左侧列表中的任意测试用例执行记录，即可展开其准备步骤（Prep）、原始通信报文（Actual）及 Oracle 逐项检查详情。
        </p>
      </div>
    );
  }

  const { prep, actual, verdict, verdict_detail } = execution;

  return (
    <div className="space-y-5">
      {/* 1. 执行摘要与判定结论 */}
      <div className="pb-4 border-b border-hairline flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-mono font-bold text-sm text-ink">{execution.case_id}</h3>
            {verdict ? (
              <VerdictBadge code={verdict} emphasis={true} size="sm" />
            ) : (
              <PendingVerdictBadge size="sm" />
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-muted flex-wrap">
            <span>
              预期结果: <strong className="text-ink">{execution.expected}</strong>
            </span>
            <span>·</span>
            <span>执行编号: {execution.id.slice(0, 8)}...</span>
          </div>
        </div>

        <div className="text-right text-[11px] font-mono text-muted space-y-0.5">
          <div className="flex items-center gap-1 justify-end">
            <Clock className="w-3 h-3" aria-hidden="true" />
            <span>开始: {new Date(execution.started_at).toLocaleString()}</span>
          </div>
          {execution.finished_at && (
            <div>完成: {new Date(execution.finished_at).toLocaleString()}</div>
          )}
        </div>
      </div>

      {/* 2. Oracle 判定详情与逐项检查 (verdict_detail) */}
      <section aria-label="判定结论与逐项检查" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>Oracle 判定结论与逐项检查 (SPEC-003 §5–6)</span>
          </div>
          {verdict_detail?.reason && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink">
              原因码: {verdict_detail.reason}
            </span>
          )}
        </div>

        {!verdict || !verdict_detail ? (
          <div className="p-3.5 rounded-lg border border-dashed border-hairline bg-surface text-xs text-muted leading-relaxed">
            <p className="font-medium text-ink mb-1">当前状态：待判定</p>
            <p>
              后端判定函数（M2 `judge`）尚未产出结果，`verdict` 为空。界面严格遵循真实性红线，不根据 HTTP 状态码或响应体自行推算结论，请等待判定函数就绪并执行判定。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-ink leading-relaxed">
              {verdict_detail.message}
            </div>

            {verdict_detail.checks.length > 0 && (
              <div className="rounded-lg border border-hairline overflow-x-auto bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1.5 px-2.5 font-medium">检查类别</th>
                      <th className="py-1.5 px-2.5 font-medium">目标 / 操作</th>
                      <th className="py-1.5 px-2.5 font-medium">预期值</th>
                      <th className="py-1.5 px-2.5 font-medium">实际值</th>
                      <th className="py-1.5 px-2.5 font-medium">结果</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {verdict_detail.checks.map((chk, idx) => (
                      <tr key={idx} className="hover:bg-surface-card/40">
                        <td className="py-1.5 px-2.5 text-ink">{chk.kind}</td>
                        <td className="py-1.5 px-2.5 text-ink">
                          {chk.target ? `${chk.target} (${chk.op})` : chk.op}
                        </td>
                        <td className="py-1.5 px-2.5 text-ink break-all">{chk.expected}</td>
                        <td className="py-1.5 px-2.5 text-ink break-all">
                          {chk.actual === null ? (
                            <span className="text-muted italic">null</span>
                          ) : (
                            chk.actual
                          )}
                        </td>
                        <td className="py-1.5 px-2.5">
                          <div>{renderCheckResultIcon(chk.result)}</div>
                          {chk.note && (
                            <div className="text-[10px] text-muted font-sans mt-0.5">
                              {chk.note}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. 前置条件准备步骤与绑定变量 (prep) */}
      <section aria-label="前置条件准备过程" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <Wrench className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>前置条件准备 (Prep Steps & Bindings)</span>
          </div>
          {prep && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink">
              状态: {prep.status === "ready" ? "ready（就绪）" : "failed（准备失败）"}
            </span>
          )}
        </div>

        {!prep ? (
          <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-muted">
            暂无准备步骤记录。
          </div>
        ) : (
          <div className="space-y-3">
            {prep.failure && (
              <div className="p-3 rounded-lg border border-hairline bg-surface-card text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <AlertTriangle className="w-3.5 h-3.5 text-body shrink-0" aria-hidden="true" />
                  <span>
                    准备失败于步骤 [{prep.failure.step}] · 归类:{" "}
                    {prep.failure.kind === "environment_error"
                      ? "environment_error（环境故障）"
                      : "precondition_unmet（前置条件不满足）"}
                  </span>
                </div>
                <p className="font-mono text-body pl-5">{prep.failure.message}</p>
              </div>
            )}

            {prep.steps.length > 0 && (
              <div className="rounded-lg border border-hairline overflow-hidden bg-surface">
                <ul className="divide-y divide-hairline text-xs">
                  {prep.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {step.ok ? (
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-[#2e7346] dark:text-[#86d19f] shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="w-3.5 h-3.5 text-[#a1202d] dark:text-[#ff9b9b] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-sans font-medium text-ink truncate">
                          {step.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-muted shrink-0">
                        {step.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {Object.keys(prep.bindings).length > 0 && (
              <div className="rounded-lg border border-hairline overflow-hidden bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1 px-2.5 font-medium">夹具 / 时钟绑定变量</th>
                      <th className="py-1 px-2.5 font-medium">实际取值</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {Object.entries(prep.bindings).map(([k, v]) => (
                      <tr key={k}>
                        <td className="py-1 px-2.5 text-ink font-semibold">{k}</td>
                        <td className="py-1 px-2.5 text-ink">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. 被测系统请求与实际响应观察量 (actual) */}
      <section aria-label="实际请求与响应证据" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-serif font-semibold text-ink">
            <Server className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>实际响应、观察量与通信证据 (Actual & Evidence)</span>
          </div>
          {actual && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink">
              transport: {actual.transport}
            </span>
          )}
        </div>

        {!actual ? (
          <div className="p-3.5 rounded-lg border border-hairline bg-surface text-xs text-muted leading-relaxed">
            未发起被测系统业务请求（`actual` 为空）。通常由前置条件或夹具准备阶段失败导致，系统已阻断后续调用。
          </div>
        ) : (
          <div className="space-y-3">
            {/* HTTP 状态与错误码 */}
            <div className="grid grid-cols-3 gap-3 p-3 rounded-lg border border-hairline bg-surface text-xs">
              <div>
                <span className="text-[11px] text-muted block mb-0.5">传输状态</span>
                <span className="font-mono font-semibold text-ink">{actual.transport}</span>
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">实际 HTTP 状态</span>
                <span className="font-mono font-semibold text-ink">
                  {actual.http_status ?? "—"}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-muted block mb-0.5">实际错误码</span>
                <span className="font-mono text-ink">{actual.error_code ?? "—"}</span>
              </div>
            </div>

            {/* 观察量字典 */}
            {Object.keys(actual.observed).length > 0 && (
              <div className="rounded-lg border border-hairline overflow-hidden bg-canvas">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-hairline bg-surface-card text-[11px] text-muted">
                      <th className="py-1.5 px-2.5 font-medium">观察量 (Observed)</th>
                      <th className="py-1.5 px-2.5 font-medium">读取结果</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {Object.entries(actual.observed).map(([obsKey, obsVal]) => (
                      <tr key={obsKey}>
                        <td className="py-1.5 px-2.5 text-ink font-semibold">{obsKey}</td>
                        <td className="py-1.5 px-2.5 text-ink">
                          {obsVal === null ? (
                            <span className="text-muted italic">null（被测系统未返回）</span>
                          ) : (
                            obsVal
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 原始请求/响应报文块（使用 code-surface / on-code 规范样式） */}
            {actual.evidence.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] text-muted font-medium block">
                  原始通信报文 ({actual.evidence.length} 次交互):
                </span>
                {actual.evidence.map((ev, idx) => (
                  <EvidenceBlock
                    key={idx}
                    evidence={ev}
                    defaultExpanded={idx === actual.evidence.length - 1}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
