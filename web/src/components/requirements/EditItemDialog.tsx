import React, { useState, useEffect } from "react";
import {
  Edit3,
  X,
  AlertCircle,
  Loader2,
  CheckSquare,
  Square,
  Info,
} from "lucide-react";
import {
  type Variable,
  type FieldDomain,
  type DecisionTable,
  type StateMachine,
  type Requirement,
  type ValidationError,
  type EditItemResponse,
  updateConstraintItem,
} from "@/api/models";
import { ApiError } from "@/api/client";
import { useDialogAccessibility } from "@/hooks/useDialogAccessibility";
import { cn } from "@/lib/utils";

type AnyConstraintItem = Variable | FieldDomain | DecisionTable | StateMachine;
type ItemCategory = "variables" | "domains" | "decision_tables" | "state_machines";

export interface EditItemDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelId: string;
  item: AnyConstraintItem;
  category: ItemCategory;
  requirements: Requirement[];
  onSuccess: (res: EditItemResponse) => void;
}

const CATEGORY_TITLES: Record<ItemCategory, string> = {
  variables: "变量 (Variable)",
  domains: "字段域 (FieldDomain)",
  decision_tables: "判定表 (DecisionTable)",
  state_machines: "状态机 (StateMachine)",
};

/**
 * 单条约束条目编辑对话框（T14.5 第 3 条）
 * - 支持快捷修订 excerpt 与 refines，同时保留完整 JSON 结构编辑器以便编辑任意深层规则
 * - 提交时调用 PUT /api/models/{id}/items/{item_id}
 * - 服务端返回 422 校验失败时，逐条列出违反的校验规则（rule / path / message）
 */
export const EditItemDialog: React.FC<EditItemDialogProps> = ({
  isOpen,
  onClose,
  modelId,
  item,
  category,
  requirements,
  onSuccess,
}) => {
  const [excerpt, setExcerpt] = useState(item.excerpt || "");
  const [refines, setRefines] = useState<string[]>(item.refines || []);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(item, null, 2));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);

  const { dialogRef } = useDialogAccessibility({
    isOpen,
    onClose,
  });

  useEffect(() => {
    if (isOpen) {
      setExcerpt(item.excerpt || "");
      setRefines(item.refines || []);
      setJsonText(JSON.stringify(item, null, 2));
      setClientError(null);
      setValidationErrors([]);
    }
  }, [isOpen, item]);

  if (!isOpen) return null;

  // 快捷控件更改 excerpt 或 refines 时，同步更新 JSON 编辑器内容
  const syncFieldToJson = (updates: Partial<{ excerpt: string; refines: string[] }>) => {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      const merged = { ...parsed, ...updates };
      setJsonText(JSON.stringify(merged, null, 2));
      setClientError(null);
    } catch {
      // 若当前 JSON 正处于手工半编辑非法状态，则只更新快捷 state，待提交时校验
    }
  };

  const handleExcerptChange = (val: string) => {
    setExcerpt(val);
    syncFieldToJson({ excerpt: val });
  };

  const toggleRefinesReq = (reqId: string) => {
    const next = refines.includes(reqId)
      ? refines.filter((r) => r !== reqId)
      : [...refines, reqId];
    setRefines(next);
    syncFieldToJson({ refines: next });
  };

  const handleJsonChange = (val: string) => {
    setJsonText(val);
    setClientError(null);
    setValidationErrors([]);
    try {
      const parsed = JSON.parse(val) as Record<string, unknown>;
      if (typeof parsed.excerpt === "string") {
        setExcerpt(parsed.excerpt);
      }
      if (Array.isArray(parsed.refines)) {
        setRefines(parsed.refines.map(String));
      }
    } catch {
      // 允许用户正在输入中间态 JSON
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError(null);
    setValidationErrors([]);

    let parsed: AnyConstraintItem;
    try {
      const raw = JSON.parse(jsonText) as unknown;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        setClientError("约束条目必须是 JSON 对象");
        return;
      }
      parsed = raw as AnyConstraintItem;
    } catch (err: unknown) {
      setClientError(
        `JSON 语法错误：${err instanceof Error ? err.message : "请检查格式"}`
      );
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await updateConstraintItem(modelId, item.id, parsed);
      onSuccess(res);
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
                path: String(obj.path || item.id),
                message: String(obj.message || "内容不符合模型约束"),
              };
            })
          );
          return;
        }
        setClientError(err.message || "保存约束条目失败");
      } else {
        setClientError(err instanceof Error ? err.message : "保存约束条目失败");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-item-dialog-title"
        tabIndex={-1}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-4 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between pb-3 border-b border-hairline shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Edit3 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <h3
              id="edit-item-dialog-title"
              className="font-serif font-semibold text-base text-ink truncate"
            >
              编辑约束条目 <span className="font-mono">{item.id}</span>
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface border border-hairline text-muted shrink-0">
              {CATEGORY_TITLES[category]}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭编辑条目对话框"
            className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto pr-1 space-y-4 flex-1">
          <div className="p-3 rounded-lg border border-hairline bg-surface text-xs text-body flex items-start gap-2">
            <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              保存编辑后将按整份模型执行一致性校验；当前工作版本的该条目评审状态会自动退回「草稿 (draft)」，既有不可变基线快照保持不变。
            </p>
          </div>

          {clientError && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/60 dark:bg-[#45191d]/60 text-xs text-[#a1202d] dark:text-[#ff9b9b]"
            >
              {clientError}
            </div>
          )}

          {validationErrors.length > 0 && (
            <div
              role="alert"
              aria-label="模型校验失败规则列表"
              className="p-3.5 rounded-lg border border-[#a1202d]/40 dark:border-[#ff9b9b]/40 bg-[#f7dcdc]/50 dark:bg-[#45191d]/50 space-y-2"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#a1202d] dark:text-[#ff9b9b]">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>模型校验未通过，违反以下 {validationErrors.length} 条规则：</span>
              </div>
              <ul className="space-y-1.5">
                {validationErrors.map((ve, idx) => (
                  <li
                    key={`${ve.rule}-${ve.path}-${idx}`}
                    className="p-2 rounded bg-canvas border border-hairline text-xs space-y-0.5"
                  >
                    <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                      <span className="px-1.5 py-0.5 rounded bg-[#f7dcdc] text-[#a1202d] dark:bg-[#45191d] dark:text-[#ff9b9b] font-bold">
                        {ve.rule}
                      </span>
                      <span className="text-muted break-all">{ve.path}</span>
                    </div>
                    <p className="text-ink">{ve.message}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form id="edit-item-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="edit-item-excerpt" className="block text-xs font-medium text-ink">
                原文摘录 (excerpt)
              </label>
              <input
                id="edit-item-excerpt"
                type="text"
                value={excerpt}
                onChange={(e) => handleExcerptChange(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-hairline bg-canvas text-xs text-ink focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>

            {requirements.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ink">
                  精化需求关联 (refines)
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-lg border border-hairline bg-canvas">
                  {requirements.map((req) => {
                    const checked = refines.includes(req.id);
                    return (
                      <button
                        key={req.id}
                        type="button"
                        onClick={() => toggleRefinesReq(req.id)}
                        aria-pressed={checked}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono border transition-colors",
                          checked
                            ? "bg-surface-strong border-ink/40 text-ink font-semibold"
                            : "bg-surface border-hairline text-muted hover:text-ink"
                        )}
                      >
                        {checked ? (
                          <CheckSquare className="w-3 h-3 text-primary" aria-hidden="true" />
                        ) : (
                          <Square className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{req.id}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="edit-item-json" className="block text-xs font-medium text-ink">
                条目完整定义 (JSON)
              </label>
              <textarea
                id="edit-item-json"
                rows={12}
                value={jsonText}
                onChange={(e) => handleJsonChange(e.target.value)}
                className="w-full p-3 rounded-lg border border-hairline bg-code-surface text-on-code font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-focus-ring"
              />
            </div>
          </form>
        </div>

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
            form="edit-item-form"
            disabled={isSubmitting}
            className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-focus-ring inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            <span>保存条目并重新校验</span>
          </button>
        </div>
      </div>
    </div>
  );
};
