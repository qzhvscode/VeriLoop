import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileCode2, Loader2, RefreshCw, AlertCircle, WifiOff } from "lucide-react";
import { ApiError } from "@/api/client";
import type { DerivedCase } from "@/api/cases";
import {
  approveScript,
  compileScript,
  listCompilations,
  listScripts,
  rejectScript,
  type CompiledScript,
  type ScriptCompileError,
  type ScriptCompileRecord,
  type ScriptStatus,
  type ScriptStep,
  type ScriptVersion,
} from "@/api/scripts";

/**
 * T16.6 第 2 项：接口脚本审查（SPEC-009 第 5、6、8 节）。
 *
 * 打开时只发 GET；编译、批准、驳回由用户点击触发。
 * 离线（503）时只显示提示，不显示任何示例脚本。
 */

interface ScriptReviewPanelProps {
  baselineId: string;
  derivedCase: DerivedCase;
}

const STATUS_LABEL: Record<ScriptStatus, string> = {
  draft: "待审查",
  approved: "已批准",
  rejected: "已驳回",
};

const RESULT_LABEL: Record<ScriptCompileRecord["result"], string> = {
  ok: "成功",
  service_error: "服务不可用",
  invalid_output: "输出无效",
};

function scriptSteps(script: CompiledScript): Array<{ phase: string; step: ScriptStep }> {
  return [
    ...script.setup.map((step) => ({ phase: "准备", step })),
    ...(script.before ?? []).map((step) => ({ phase: "请求前读取", step })),
    { phase: "被测请求", step: script.request },
    ...(script.after ?? []).map((step) => ({ phase: "请求后读取", step })),
  ];
}

/** 脚本中出现的 {{inputs.x}} 名称 */
function referencedInputs(script: CompiledScript): Set<string> {
  const text = JSON.stringify([script.setup, script.request]);
  const names = new Set<string>();
  for (const match of text.matchAll(/\{\{\s*inputs\.([^{}\s]+)\s*\}\}/g)) {
    if (match[1]) names.add(match[1]);
  }
  return names;
}

function observationSource(item: CompiledScript["observe"][number]): string {
  if ("diff" in item) {
    const [a, b] = item.diff;
    return `${a.from}${a.pointer} − ${b.from}${b.pointer}`;
  }
  if ("count" in item) return `count(${item.count.from}${item.count.pointer})`;
  return `${item.from}${item.pointer}`;
}

function tokens(record: ScriptCompileRecord): string {
  if (record.input_tokens === null && record.output_tokens === null) return "—";
  return `${record.input_tokens ?? "—"} / ${record.output_tokens ?? "—"}`;
}

export const ScriptReviewPanel: React.FC<ScriptReviewPanelProps> = ({ baselineId, derivedCase }) => {
  const caseId = derivedCase.test_case.id;
  const [versions, setVersions] = useState<ScriptVersion[]>([]);
  const [compilations, setCompilations] = useState<ScriptCompileRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isCompiling, setIsCompiling] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);

  const [reviewer, setReviewer] = useState("");
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [scriptList, compileList] = await Promise.all([
        listScripts(baselineId, caseId),
        listCompilations(baselineId, caseId),
      ]);
      setVersions(scriptList);
      setCompilations(compileList);
      setSelectedId((prev) =>
        prev && scriptList.some((v) => v.id === prev) ? prev : (scriptList[0]?.id ?? null)
      );
    } catch (err: unknown) {
      setVersions([]);
      setCompilations([]);
      setSelectedId(null);
      setLoadError(err instanceof Error ? err.message : "加载脚本失败");
    } finally {
      setIsLoading(false);
    }
  }, [baselineId, caseId]);

  useEffect(() => {
    setOfflineMessage(null);
    setCompileError(null);
    setReviewError(null);
    setComment("");
    void load();
  }, [load]);

  const selected = useMemo(
    () => versions.find((v) => v.id === selectedId) ?? null,
    [versions, selectedId]
  );

  const handleCompile = async () => {
    setIsCompiling(true);
    setOfflineMessage(null);
    setCompileError(null);
    try {
      const created = await compileScript(baselineId, caseId);
      setSelectedId(created.id);
    } catch (err: unknown) {
      const detail =
        err instanceof ApiError && (err.data as Partial<ScriptCompileError> | null)?.detail;
      if (err instanceof ApiError && err.status === 503) {
        setOfflineMessage(detail || "大模型服务不可用，可改用手写适配层");
      } else if (err instanceof ApiError && err.status === 422) {
        setCompileError(`编译输出不是合法脚本，未生成版本：${detail || err.message}`);
      } else {
        setCompileError(err instanceof Error ? err.message : "编译失败");
      }
    } finally {
      setIsCompiling(false);
      await load();
    }
  };

  const handleReview = async (action: "approve" | "reject") => {
    if (!selected) return;
    setReviewError(null);
    if (!reviewer.trim()) {
      setReviewError("请填写审查人");
      return;
    }
    if (action === "reject" && !comment.trim()) {
      setReviewError("驳回必须填写意见");
      return;
    }
    setIsReviewing(true);
    try {
      const input = { reviewer: reviewer.trim(), comment: comment.trim() };
      const updated =
        action === "approve"
          ? await approveScript(selected.id, input)
          : await rejectScript(selected.id, input);
      setVersions((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      setComment("");
    } catch (err: unknown) {
      setReviewError(err instanceof Error ? err.message : "审查提交失败");
    } finally {
      setIsReviewing(false);
    }
  };

  const inputsUsed = selected ? referencedInputs(selected.script) : new Set<string>();
  const observed = new Set(selected?.script.observe.map((o) => o.target) ?? []);
  const assertionTargets = Array.from(
    new Set((derivedCase.outcome.assertions ?? []).map((a) => a.target))
  );

  return (
    <section
      aria-labelledby="script-review-heading"
      className="mt-4 border border-hairline rounded-xl bg-surface-card p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id="script-review-heading" className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <FileCode2 className="w-4 h-4" aria-hidden="true" />
            接口脚本审查
          </h3>
          <p className="text-[11px] text-muted mt-0.5">
            大模型把本用例编译为接口脚本；脚本只做准备、请求和取观察量，判定仍由基线预期完成。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCompile()}
          disabled={isCompiling || isLoading}
          className="h-8 px-3 rounded-md bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {isCompiling && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
          {isCompiling ? "编译中" : "编译新版本"}
        </button>
      </div>

      {offlineMessage && (
        <div role="alert" className="p-3 rounded-lg border border-hairline bg-surface text-xs text-ink flex gap-2">
          <WifiOff className="w-4 h-4 shrink-0 text-muted" aria-hidden="true" />
          <div>
            <p className="font-medium">离线模式：{offlineMessage}</p>
            <p className="text-muted mt-0.5">
              未生成脚本。已批准的脚本和手写适配层照常可以运行。
            </p>
          </div>
        </div>
      )}
      {compileError && (
        <p role="alert" className="text-xs text-[#a1202d] dark:text-[#ff9b9b]">
          {compileError}
        </p>
      )}

      {isLoading ? (
        <p className="text-xs text-muted flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          正在加载脚本与编译记录
        </p>
      ) : loadError ? (
        <div role="alert" className="flex items-center justify-between gap-2 p-3 rounded-lg border border-hairline bg-surface text-xs">
          <span className="flex items-center gap-1.5 text-[#a1202d] dark:text-[#ff9b9b]">
            <AlertCircle className="w-4 h-4" aria-hidden="true" />
            加载脚本失败：{loadError}
          </span>
          <button
            type="button"
            onClick={() => void load()}
            className="h-7 px-2 rounded-md border border-hairline bg-canvas text-ink inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            重试
          </button>
        </div>
      ) : (
        <>
          {versions.length === 0 ? (
            <p className="text-xs text-muted">本用例还没有脚本版本。</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label htmlFor="script-version-select" className="text-muted">
                脚本版本
              </label>
              <select
                id="script-version-select"
                value={selectedId ?? ""}
                onChange={(e) => setSelectedId(e.target.value)}
                className="h-8 px-2 rounded-md border border-hairline bg-canvas text-ink"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.version} · {STATUS_LABEL[v.status]}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selected && (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
                {[
                  ["状态", STATUS_LABEL[selected.status]],
                  [
                    "模型",
                    `${selected.compilation.provider ?? "—"} / ${selected.compilation.model ?? "—"}`,
                  ],
                  ["token（输入 / 输出）", tokens(selected.compilation)],
                  ["提示词 · 温度", `${selected.compilation.prompt_version} · ${selected.compilation.temperature}`],
                ].map(([label, value]) => (
                  <div key={label} className="p-2 rounded-md border border-hairline bg-canvas min-w-0">
                    <dt className="text-muted">{label}</dt>
                    <dd className="font-mono text-ink break-all">{value}</dd>
                  </div>
                ))}
              </dl>

              <div>
                <h4 className="text-xs font-semibold text-ink mb-1.5">
                  静态检查（S1～S7）
                </h4>
                {selected.check_issues.length === 0 ? (
                  <p className="text-xs text-muted">全部通过</p>
                ) : (
                  <ul className="space-y-1 text-xs" aria-label="静态检查问题">
                    {selected.check_issues.map((issue, idx) => (
                      <li
                        key={`${issue.rule}-${issue.path}-${idx}`}
                        className="p-2 rounded-md border border-hairline bg-surface"
                      >
                        <span className="font-mono font-semibold">{issue.rule}</span>
                        <span className="font-mono text-muted mx-1.5">{issue.path}</span>
                        <span className="text-ink">{issue.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-ink">用例（来自基线）</h4>
                  <table className="w-full text-[11px] border border-hairline rounded-md overflow-hidden">
                    <caption className="sr-only">用例输入是否在脚本中引用</caption>
                    <thead className="bg-surface text-muted">
                      <tr>
                        <th className="text-left p-1.5 font-medium">输入</th>
                        <th className="text-left p-1.5 font-medium">取值</th>
                        <th className="text-left p-1.5 font-medium">脚本引用</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {Object.entries(derivedCase.test_case.inputs).map(([name, value]) => (
                        <tr key={name}>
                          <td className="p-1.5 font-mono">{name}</td>
                          <td className="p-1.5 font-mono break-all">{value}</td>
                          <td className="p-1.5">{inputsUsed.has(name) ? "已引用" : "未引用"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {derivedCase.test_case.preconditions.length > 0 && (
                    <p className="text-[11px] text-muted">
                      前置条件：{derivedCase.test_case.preconditions.join("；")}
                    </p>
                  )}
                  <table className="w-full text-[11px] border border-hairline rounded-md overflow-hidden">
                    <caption className="sr-only">预期断言涉及的观察量是否由脚本采集</caption>
                    <thead className="bg-surface text-muted">
                      <tr>
                        <th className="text-left p-1.5 font-medium">
                          预期 {derivedCase.outcome.id} 的观察量
                        </th>
                        <th className="text-left p-1.5 font-medium">脚本采集</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {assertionTargets.length === 0 ? (
                        <tr>
                          <td className="p-1.5 text-muted" colSpan={2}>
                            预期没有断言，只比对状态码和错误码
                          </td>
                        </tr>
                      ) : (
                        assertionTargets.map((target) => (
                          <tr key={target}>
                            <td className="p-1.5 font-mono">{target}</td>
                            <td className="p-1.5">{observed.has(target) ? "已采集" : "未采集"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2 min-w-0">
                  <h4 className="text-xs font-semibold text-ink">脚本 v{selected.version}</h4>
                  <ol className="space-y-1 text-[11px]">
                    {scriptSteps(selected.script).map(({ phase, step }) => (
                      <li key={`${phase}-${step.name}`} className="p-2 rounded-md border border-hairline bg-canvas min-w-0">
                        <span className="text-muted">{phase}</span>
                        <span className="font-mono text-ink ml-1.5">{step.name}</span>
                        <div className="font-mono break-all">
                          {step.method} {step.path}
                        </div>
                      </li>
                    ))}
                  </ol>
                  <ul className="space-y-0.5 text-[11px]" aria-label="脚本采集的观察量">
                    {selected.script.observe.map((item) => (
                      <li key={item.target} className="font-mono break-all">
                        {item.target} ← {observationSource(item)}
                      </li>
                    ))}
                  </ul>
                  <details className="text-[11px]">
                    <summary className="cursor-pointer text-muted">完整脚本 JSON</summary>
                    <pre className="mt-1 p-2 rounded-md bg-surface border border-hairline overflow-x-auto max-h-72">
                      {JSON.stringify(selected.script, null, 2)}
                    </pre>
                  </details>
                </div>
              </div>

              {selected.review ? (
                <p className="text-xs text-ink p-2 rounded-md border border-hairline bg-surface">
                  {selected.review.reviewer} 于 {selected.review.reviewed_at}{" "}
                  {STATUS_LABEL[selected.status]}
                  {selected.review.comment && `：${selected.review.comment}`}
                </p>
              ) : selected.status === "draft" ? (
                <div className="space-y-2 pt-1 border-t border-hairline">
                  <h4 className="text-xs font-semibold text-ink pt-2">人工审查</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="script-reviewer" className="block text-[11px] text-muted mb-0.5">
                        审查人
                      </label>
                      <input
                        id="script-reviewer"
                        value={reviewer}
                        onChange={(e) => setReviewer(e.target.value)}
                        className="w-full h-8 px-2 rounded-md border border-hairline bg-canvas text-xs text-ink"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label htmlFor="script-comment" className="block text-[11px] text-muted mb-0.5">
                        意见（驳回时必填）
                      </label>
                      <input
                        id="script-comment"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="w-full h-8 px-2 rounded-md border border-hairline bg-canvas text-xs text-ink"
                      />
                    </div>
                  </div>
                  {reviewError && (
                    <p role="alert" className="text-xs text-[#a1202d] dark:text-[#ff9b9b]">
                      {reviewError}
                    </p>
                  )}
                  <div className="flex gap-2 justify-end">
                    <button
                      type="button"
                      disabled={isReviewing}
                      onClick={() => void handleReview("reject")}
                      className="h-8 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink disabled:opacity-50"
                    >
                      驳回
                    </button>
                    <button
                      type="button"
                      disabled={isReviewing}
                      onClick={() => void handleReview("approve")}
                      className="h-8 px-3 rounded-md bg-primary text-primary-foreground hover:bg-primary-hover text-xs font-medium disabled:opacity-50"
                    >
                      批准
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted">静态检查未通过，该版本已自动驳回，请重新编译。</p>
              )}
            </div>
          )}

          {compilations.length > 0 && (
            <details className="text-[11px]">
              <summary className="cursor-pointer text-muted">
                编译记录（{compilations.length} 次）
              </summary>
              <table className="w-full mt-1 border border-hairline">
                <thead className="bg-surface text-muted">
                  <tr>
                    <th className="text-left p-1.5 font-medium">开始时间</th>
                    <th className="text-left p-1.5 font-medium">结果</th>
                    <th className="text-left p-1.5 font-medium">模型</th>
                    <th className="text-left p-1.5 font-medium">token</th>
                    <th className="text-left p-1.5 font-medium">耗时</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono">
                  {compilations.map((record) => (
                    <tr key={record.id}>
                      <td className="p-1.5">{record.started_at}</td>
                      <td className="p-1.5">{RESULT_LABEL[record.result]}</td>
                      <td className="p-1.5">{record.model ?? "—"}</td>
                      <td className="p-1.5">{tokens(record)}</td>
                      <td className="p-1.5">{record.duration_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </>
      )}
    </section>
  );
};
