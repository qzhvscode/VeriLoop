import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  Trash2,
  AlertCircle,
  Loader2,
  Info,
  Code2,
  ListChecks,
  Eye,
} from "lucide-react";
import {
  type Outcome,
  type Observation,
  type Assertion,
  type ValidationError,
  type ModelDefinitionEditResponse,
  createOutcome,
  updateOutcome,
  createObservation,
  updateObservation,
} from "@/api/models";
import { ApiError } from "@/api/client";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";

export interface DefinitionEditDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  kind: "outcome" | "observation";
  mode: "create" | "edit";
  initialOutcome?: Outcome | null;
  initialObservation?: Observation | null;
  existingObservations?: Observation[];
  defaultChangedBy?: string;
  onSuccess: (
    res: ModelDefinitionEditResponse<Outcome | Observation>,
    changedBy: string
  ) => void;
}

const OBSERVATION_TYPES = [
  "int",
  "decimal",
  "date",
  "duration",
  "enum",
  "string",
  "bool",
] as const;

const ASSERTION_OPS: Array<Assertion["op"]> = ["eq", "ne", "in"];

function buildInitialOutcome(initial?: Outcome | null): Outcome {
  if (initial) {
    return {
      id: initial.id,
      kind: initial.kind,
      error_code: initial.error_code ?? null,
      http_status: initial.http_status ?? null,
      assertions: (initial.assertions ?? []).map((a) => ({ ...a })),
    };
  }
  return {
    id: "",
    kind: "accept",
    error_code: null,
    http_status: 200,
    assertions: [],
  };
}

function buildInitialObservation(initial?: Observation | null): Observation {
  if (initial) {
    return {
      id: initial.id,
      type: initial.type,
      definition: initial.definition,
    };
  }
  return {
    id: "",
    type: "string",
    definition: "",
  };
}

/**
 * 预期结果（Outcome）与观察量（Observation）新增/编辑对话框（T16.6 第 1 条）
 * - 修改将直接更新工作版本模型，影响已有约束条目将退回草稿，但历史基线快照保持不变
 * - 服务端返回 HTTP 422 时逐条列出违反的校验规则（rule）、路径（path）与说明（message）
 */
export const DefinitionEditDialog: React.FC<DefinitionEditDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  kind,
  mode,
  initialOutcome = null,
  initialObservation = null,
  existingObservations = [],
  defaultChangedBy = "",
  onSuccess,
}) => {
  const [changedBy, setChangedBy] = useState(defaultChangedBy);
  const [useJsonMode, setUseJsonMode] = useState(false);

  // 预期结果表单字段
  const [outcomeId, setOutcomeId] = useState("");
  const [outcomeKind, setOutcomeKind] = useState<"accept" | "reject">("accept");
  const [httpStatusInput, setHttpStatusInput] = useState("");
  const [errorCodeInput, setErrorCodeInput] = useState("");
  const [assertions, setAssertions] = useState<Assertion[]>([]);

  // 观察量表单字段
  const [obsId, setObsId] = useState("");
  const [obsType, setObsType] = useState("string");
  const [obsDefinition, setObsDefinition] = useState("");

  // 高级 JSON 模式原文
  const [jsonText, setJsonText] = useState("");

  // 提交与报错状态
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (!isOpen) return;
    setChangedBy((prev) => prev || defaultChangedBy);
    setUseJsonMode(false);
    setClientError(null);
    setValidationErrors([]);

    if (kind === "outcome") {
      const base = buildInitialOutcome(mode === "edit" ? initialOutcome : null);
      setOutcomeId(base.id);
      setOutcomeKind(base.kind);
      setHttpStatusInput(
        base.http_status !== null && base.http_status !== undefined
          ? String(base.http_status)
          : ""
      );
      setErrorCodeInput(base.error_code ?? "");
      setAssertions(base.assertions ?? []);
      setJsonText(JSON.stringify(base, null, 2));
    } else {
      const base = buildInitialObservation(mode === "edit" ? initialObservation : null);
      setObsId(base.id);
      setObsType(base.type);
      setObsDefinition(base.definition);
      setJsonText(JSON.stringify(base, null, 2));
    }
  }, [isOpen, kind, mode, initialOutcome, initialObservation, defaultChangedBy]);

  if (!isOpen) return null;

  const assembleContentFromForm = (): Outcome | Observation | null => {
    if (kind === "outcome") {
      const trimmedId = outcomeId.trim();
      if (!trimmedId) {
        setClientError("请填写预期结果编号（例如 out.refund_rate10）");
        return null;
      }
      const trimmedStatus = httpStatusInput.trim();
      let parsedStatus: number | null = null;
      if (trimmedStatus !== "") {
        if (!/^\d+$/.test(trimmedStatus)) {
          setClientError("HTTP 状态码必须为整数（或留空）");
          return null;
        }
        parsedStatus = Number(trimmedStatus);
      }
      const trimmedCode = errorCodeInput.trim();
      return {
        id: trimmedId,
        kind: outcomeKind,
        http_status: parsedStatus,
        error_code: trimmedCode === "" ? null : trimmedCode,
        assertions: assertions.map((a) => ({
          target: a.target.trim(),
          op: a.op,
          expr: a.expr.trim(),
        })),
      };
    }

    const trimmedObsId = obsId.trim();
    if (!trimmedObsId) {
      setClientError("请填写观察量编号（例如 obs.refund_fee）");
      return null;
    }
    return {
      id: trimmedObsId,
      type: obsType.trim() || "string",
      definition: obsDefinition.trim(),
    };
  };

  const handleToggleMode = () => {
    setClientError(null);
    setValidationErrors([]);
    if (!useJsonMode) {
      const obj = assembleContentFromForm();
      if (obj) {
        setJsonText(JSON.stringify(obj, null, 2));
      }
      setUseJsonMode(true);
    } else {
      try {
        const parsed = JSON.parse(jsonText) as Record<string, unknown>;
        if (kind === "outcome") {
          if (typeof parsed.id === "string") setOutcomeId(parsed.id);
          if (parsed.kind === "accept" || parsed.kind === "reject") {
            setOutcomeKind(parsed.kind);
          }
          setHttpStatusInput(
            parsed.http_status !== null && parsed.http_status !== undefined
              ? String(parsed.http_status)
              : ""
          );
          setErrorCodeInput(
            typeof parsed.error_code === "string" ? parsed.error_code : ""
          );
          if (Array.isArray(parsed.assertions)) {
            setAssertions(
              parsed.assertions.map((item) => {
                const a = item as Partial<Assertion>;
                return {
                  target: String(a.target ?? ""),
                  op: a.op === "ne" || a.op === "in" ? a.op : "eq",
                  expr: String(a.expr ?? ""),
                };
              })
            );
          }
        } else {
          if (typeof parsed.id === "string") setObsId(parsed.id);
          if (typeof parsed.type === "string") setObsType(parsed.type);
          if (typeof parsed.definition === "string") setObsDefinition(parsed.definition);
        }
        setUseJsonMode(false);
      } catch (err: unknown) {
        setClientError(
          `当前 JSON 无法解析，暂不能切回表单：${
            err instanceof Error ? err.message : "请检查语法"
          }`
        );
      }
    }
  };

  const handleAddAssertion = () => {
    setAssertions((prev) => [...prev, { target: "", op: "eq", expr: "" }]);
  };

  const handleUpdateAssertion = (idx: number, patch: Partial<Assertion>) => {
    setAssertions((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveAssertion = (idx: number) => {
    setAssertions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError(null);
    setValidationErrors([]);

    const trimmedChangedBy = changedBy.trim();
    if (!trimmedChangedBy) {
      setClientError("请填写修改人姓名或标识（changed_by）");
      return;
    }

    let contentToSubmit: Outcome | Observation | null = null;
    if (useJsonMode) {
      try {
        const raw = JSON.parse(jsonText) as unknown;
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
          setClientError("提交内容必须是 JSON 对象");
          return;
        }
        contentToSubmit = raw as Outcome | Observation;
      } catch (err: unknown) {
        setClientError(
          `JSON 语法错误：${err instanceof Error ? err.message : "请检查格式"}`
        );
        return;
      }
    } else {
      contentToSubmit = assembleContentFromForm();
      if (!contentToSubmit) return;
    }

    if (mode === "edit") {
      const originalId = kind === "outcome" ? initialOutcome?.id : initialObservation?.id;
      if (originalId && contentToSubmit.id !== originalId) {
        setClientError(`编辑时不能修改编号，请保持为 ${originalId}`);
        return;
      }
    }

    try {
      setIsSubmitting(true);
      let res: ModelDefinitionEditResponse<Outcome | Observation>;
      if (kind === "outcome") {
        const outcomeContent = contentToSubmit as Outcome;
        if (mode === "create") {
          res = await createOutcome(modelId, {
            changed_by: trimmedChangedBy,
            content: outcomeContent,
          });
        } else {
          const targetId = initialOutcome?.id ?? outcomeContent.id;
          res = await updateOutcome(modelId, targetId, {
            changed_by: trimmedChangedBy,
            content: outcomeContent,
          });
        }
      } else {
        const obsContent = contentToSubmit as Observation;
        if (mode === "create") {
          res = await createObservation(modelId, {
            changed_by: trimmedChangedBy,
            content: obsContent,
          });
        } else {
          const targetId = initialObservation?.id ?? obsContent.id;
          res = await updateObservation(modelId, targetId, {
            changed_by: trimmedChangedBy,
            content: obsContent,
          });
        }
      }
      onSuccess(res, trimmedChangedBy);
      onClose();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const data = err.data as { errors?: unknown; detail?: string } | undefined;
        if (data && Array.isArray(data.errors) && data.errors.length > 0) {
          setValidationErrors(
            data.errors.map((ve: unknown) => {
              const obj = ve as Partial<ValidationError>;
              return {
                rule: String(obj.rule || "校验失败"),
                path: String(obj.path || kind),
                message: String(obj.message || "内容不符合模型约束"),
              };
            })
          );
          return;
        }
        setClientError(err.message || "保存定义失败");
      } else {
        setClientError(err instanceof Error ? err.message : "保存定义失败");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const titleAction = mode === "create" ? "新增" : "编辑";
  const titleSubject = kind === "outcome" ? "预期结果" : "观察量";
  const targetIdLabel =
    mode === "edit"
      ? kind === "outcome"
        ? initialOutcome?.id
        : initialObservation?.id
      : null;

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="def-edit-dialog-title"
        tabIndex={-1}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-4 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            {kind === "outcome" ? (
              <ListChecks className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            )}
            <h3
              id="def-edit-dialog-title"
              className="font-serif font-semibold text-base text-ink truncate"
            >
              {titleAction}
              {titleSubject}
              {targetIdLabel && <span className="font-mono ml-2">{targetIdLabel}</span>}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleMode}
              className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
            >
              <Code2 className="w-3 h-3 text-muted" aria-hidden="true" />
              <span>{useJsonMode ? "切换结构化表单" : "切换 JSON 模式"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-2.5 rounded-lg border border-hairline bg-surface text-xs text-muted flex items-start gap-2 shrink-0">
          <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            保存后会执行全模型校验（V1–V10），并写入不可篡改的修改记录；受影响的约束条目将自动退回「草稿」，历史基线快照保持原样。
          </span>
        </div>

        {/* 客户端或 409 / 404 错误 */}
        {clientError && (
          <div
            role="alert"
            className="p-3 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 text-xs text-[#a1202d] dark:text-[#ff9b9b] flex items-center gap-2 shrink-0"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{clientError}</span>
          </div>
        )}

        {/* 服务端 422 校验失败：逐条列出违反的规则、路径与说明 */}
        {validationErrors.length > 0 && (
          <div
            role="alert"
            aria-label="模型校验失败详情"
            className="p-3 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 space-y-2 max-h-40 overflow-y-auto shrink-0"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#a1202d] dark:text-[#ff9b9b]">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>模型校验未通过（共 {validationErrors.length} 条违反规则，本次未保存）：</span>
            </div>
            <ul className="space-y-1 text-xs">
              {validationErrors.map((err, i) => (
                <li
                  key={i}
                  className="p-2 rounded bg-canvas border border-hairline font-mono text-[11px] space-y-0.5"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-[#f7dcdc] dark:bg-[#45191d] text-[#a1202d] dark:text-[#ff9b9b] font-semibold">
                      规则 {err.rule}
                    </span>
                    <span className="text-muted break-all">路径: {err.path}</span>
                  </div>
                  <div className="font-sans text-ink">{err.message}</div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto pr-1 flex-1">
          {/* 必填提交者 / 修改人 */}
          <div className="space-y-1">
            <label
              htmlFor="def-changed-by-input"
              className="block text-xs font-medium text-ink"
            >
              修改人 / 提交者 <span className="text-primary">*</span>
            </label>
            <input
              id="def-changed-by-input"
              type="text"
              value={changedBy}
              onChange={(e) => {
                setChangedBy(e.target.value);
                if (clientError) setClientError(null);
              }}
              placeholder="例如: 负责人 / 评审员"
              className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
            />
          </div>

          {useJsonMode ? (
            <div className="space-y-1">
              <label
                htmlFor="def-json-editor"
                className="block text-xs font-medium text-ink"
              >
                定义 JSON 内容
              </label>
              <textarea
                id="def-json-editor"
                rows={12}
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setClientError(null);
                  setValidationErrors([]);
                }}
                spellCheck={false}
                className="w-full p-3 rounded-lg border border-hairline bg-code-surface text-on-code font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>
          ) : kind === "outcome" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="def-id-input"
                    className="block text-xs font-medium text-ink"
                  >
                    预期结果编号 <span className="text-primary">*</span>
                  </label>
                  <input
                    id="def-id-input"
                    type="text"
                    value={outcomeId}
                    readOnly={mode === "edit"}
                    onChange={(e) => setOutcomeId(e.target.value)}
                    placeholder="例如: out.refund_rate10"
                    className={`w-full h-9 px-3 rounded-md border border-hairline text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring ${
                      mode === "edit" ? "bg-surface cursor-not-allowed opacity-80" : "bg-canvas"
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="outcome-kind-select"
                    className="block text-xs font-medium text-ink"
                  >
                    响应处理类型 <span className="text-primary">*</span>
                  </label>
                  <select
                    id="outcome-kind-select"
                    value={outcomeKind}
                    onChange={(e) => {
                      const next = e.target.value === "reject" ? "reject" : "accept";
                      setOutcomeKind(next);
                      // 新增时切到拒绝，清掉接受结果的默认 200，避免误存
                      if (mode === "create" && next === "reject" && httpStatusInput.trim() === "200") {
                        setHttpStatusInput("");
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  >
                    <option value="accept">接受处理 (accept)</option>
                    <option value="reject">拒绝请求 (reject)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="outcome-http-status-input"
                    className="block text-xs font-medium text-ink"
                  >
                    预期 HTTP 状态码（可选）
                  </label>
                  <input
                    id="outcome-http-status-input"
                    type="text"
                    inputMode="numeric"
                    value={httpStatusInput}
                    onChange={(e) => setHttpStatusInput(e.target.value)}
                    placeholder={
                      outcomeKind === "reject"
                        ? "拒绝通常为 4xx，如 409、422"
                        : "例如: 200，留空表示不限"
                    }
                    className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="outcome-error-code-input"
                    className="block text-xs font-medium text-ink"
                  >
                    预期错误码（可选）
                  </label>
                  <input
                    id="outcome-error-code-input"
                    type="text"
                    value={errorCodeInput}
                    onChange={(e) => setErrorCodeInput(e.target.value)}
                    placeholder="例如: INVALID_STATE，成功场景留空"
                    className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  />
                </div>
              </div>

              {/* 断言编辑器 */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">
                    断言（assertions）
                  </span>
                  <button
                    type="button"
                    onClick={handleAddAssertion}
                    className="h-7 px-2.5 rounded border border-hairline bg-canvas text-[11px] font-medium text-ink hover:bg-surface-strong inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>添加断言</span>
                  </button>
                </div>

                {existingObservations.length > 0 && (
                  <datalist id="obs-target-datalist">
                    {existingObservations.map((obs) => (
                      <option key={obs.id} value={obs.id}>
                        {obs.id} ({obs.type})
                      </option>
                    ))}
                  </datalist>
                )}

                {assertions.length === 0 ? (
                  <div className="p-3 rounded-lg border border-dashed border-hairline bg-surface text-[11px] text-muted">
                    尚未添加断言；若需校验观察量，请点击右上「添加断言」。
                  </div>
                ) : (
                  <div className="space-y-2">
                    {assertions.map((ast, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg border border-hairline bg-surface grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <div className="sm:col-span-4">
                          <label className="sr-only" htmlFor={`ast-target-${idx}`}>
                            断言目标观察量
                          </label>
                          <input
                            id={`ast-target-${idx}`}
                            type="text"
                            list={
                              existingObservations.length > 0
                                ? "obs-target-datalist"
                                : undefined
                            }
                            value={ast.target}
                            onChange={(e) =>
                              handleUpdateAssertion(idx, { target: e.target.value })
                            }
                            placeholder="目标观察量 (如 order.status)"
                            className="w-full h-8 px-2 rounded border border-hairline bg-canvas font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="sr-only" htmlFor={`ast-op-${idx}`}>
                            断言比较符
                          </label>
                          <select
                            id={`ast-op-${idx}`}
                            value={ast.op}
                            onChange={(e) =>
                              handleUpdateAssertion(idx, {
                                op: e.target.value as Assertion["op"],
                              })
                            }
                            className="w-full h-8 px-2 rounded border border-hairline bg-canvas font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                          >
                            {ASSERTION_OPS.map((op) => (
                              <option key={op} value={op}>
                                {op}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-5">
                          <label className="sr-only" htmlFor={`ast-expr-${idx}`}>
                            预期表达式
                          </label>
                          <input
                            id={`ast-expr-${idx}`}
                            type="text"
                            value={ast.expr}
                            onChange={(e) =>
                              handleUpdateAssertion(idx, { expr: e.target.value })
                            }
                            placeholder="预期表达式 (如 '已支付')"
                            className="w-full h-8 px-2 rounded border border-hairline bg-canvas font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveAssertion(idx)}
                            aria-label={`删除第 ${idx + 1} 条断言`}
                            className="p-1.5 rounded text-muted hover:text-[#a1202d] dark:hover:text-[#ff9b9b] hover:bg-canvas"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="def-id-input"
                    className="block text-xs font-medium text-ink"
                  >
                    观察量编号 <span className="text-primary">*</span>
                  </label>
                  <input
                    id="def-id-input"
                    type="text"
                    value={obsId}
                    readOnly={mode === "edit"}
                    onChange={(e) => setObsId(e.target.value)}
                    placeholder="例如: order.status"
                    className={`w-full h-9 px-3 rounded-md border border-hairline text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring ${
                      mode === "edit" ? "bg-surface cursor-not-allowed opacity-80" : "bg-canvas"
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="obs-type-select"
                    className="block text-xs font-medium text-ink"
                  >
                    值类型 (type) <span className="text-primary">*</span>
                  </label>
                  <select
                    id="obs-type-select"
                    value={obsType}
                    onChange={(e) => setObsType(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md border border-hairline bg-canvas text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                  >
                    {OBSERVATION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="obs-definition-input"
                  className="block text-xs font-medium text-ink"
                >
                  观察量定义说明 (definition) <span className="text-primary">*</span>
                </label>
                <textarea
                  id="obs-definition-input"
                  rows={4}
                  value={obsDefinition}
                  onChange={(e) => setObsDefinition(e.target.value)}
                  placeholder="说明该观察量的业务语义、采集来源与计算口径"
                  className="w-full p-2.5 rounded-md border border-hairline bg-canvas text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
                />
              </div>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-focus-ring inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>{mode === "create" ? "确认新增并校验" : "保存修改并校验"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
