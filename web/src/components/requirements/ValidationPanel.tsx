import React from "react";
import { ValidationResult, ValidationError } from "@/api/models";
import { AlertTriangle, ShieldCheck, RefreshCw, ChevronRight } from "lucide-react";

interface ValidationPanelProps {
  result: ValidationResult | null;
  isValidating: boolean;
  onRevalidate: () => void;
  onSelectPath?: (path: string) => void;
}

export const ValidationPanel: React.FC<ValidationPanelProps> = ({
  result,
  isValidating,
  onRevalidate,
  onSelectPath,
}) => {
  if (!result) return null;

  const { valid, errors } = result;

  return (
    <div className="rounded-xl border border-hairline bg-surface-card p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {valid ? (
            <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          )}
          <div>
            <h3 className="font-serif font-semibold text-sm text-ink">
              {valid ? "约束模型完整性校验通过" : `发现 ${errors.length} 项约束校验错误`}
            </h3>
            <p className="text-xs text-muted">
              {valid
                ? "规则 V1–V10 全部检测合格，所有 ID、划分与预期引用均闭合完整。"
                : "根据 SPEC-001 规范，存在未闭合引用、重叠划分或缺失预期，请先修复。"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRevalidate}
          disabled={isValidating}
          className="h-8 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-muted ${isValidating ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>重新校验</span>
        </button>
      </div>

      {!valid && errors.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-hairline">
          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
            {errors.map((err: ValidationError, idx: number) => {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectPath?.(err.path)}
                  className="w-full text-left p-2.5 rounded-lg bg-surface hover:bg-surface-strong border border-hairline transition-colors flex items-start justify-between gap-3 group"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        {err.rule}
                      </span>
                      <span className="font-mono text-xs font-semibold text-ink truncate">
                        {err.path}
                      </span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed font-sans">{err.message}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted group-hover:text-ink shrink-0 mt-1 transition-colors" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
