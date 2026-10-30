import React, { useState } from "react";
import { importModel, ModelResponse } from "@/api/models";
import { X, UploadCloud, FileCode, Loader2, Sparkles } from "lucide-react";
// 引入 TrainLab 官方约束模型作为开箱即用的范例
import defaultTrainLabYaml from "../../../../core/tests/golden/trainlab/model.yaml?raw";

interface ImportModelDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (data: ModelResponse) => void;
}

export const ImportModelDialog: React.FC<ImportModelDialogProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [yamlText, setYamlText] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setYamlText(content);
    };
    reader.readAsText(file);
  };

  const handleLoadTrainLabPreset = () => {
    if (defaultTrainLabYaml) {
      setYamlText(defaultTrainLabYaml);
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yamlText.trim()) {
      setError("请粘贴 YAML 内容或上传模型文件");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      const res = await importModel(yamlText);
      onSuccess(res);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "导入模型失败，请检查 YAML 格式与字段闭合";
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-model-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl rounded-xl border border-hairline bg-surface-card p-6 shadow-xl space-y-5 animate-in fade-in-50 zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-hairline shrink-0">
          <div className="flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-primary" aria-hidden="true" />
            <h3 id="import-model-title" className="font-serif font-semibold text-base text-ink">
              导入约束模型 (YAML)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭对话框"
            className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface focus:outline-none focus:ring-2 focus:ring-focus-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 shrink-0">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="yaml-file-input"
                className="cursor-pointer h-8 px-3 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-surface flex items-center gap-1.5 focus-within:ring-2 focus-within:ring-focus-ring"
              >
                <FileCode className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
                <span>选择本地 .yaml 文件</span>
                <input
                  id="yaml-file-input"
                  type="file"
                  accept=".yaml,.yml"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>

              {defaultTrainLabYaml && (
                <button
                  type="button"
                  onClick={handleLoadTrainLabPreset}
                  className="h-8 px-3 rounded-md border border-hairline bg-surface text-ink text-xs font-medium hover:bg-surface-strong flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-focus-ring"
                >
                  <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>载入 TrainLab 业务规则模型</span>
                </button>
              )}
            </div>
            <span className="text-[11px] text-muted font-mono">
              {yamlText ? `${yamlText.length} 字符` : "支持直接粘贴 YAML"}
            </span>
          </div>

          <div className="space-y-1.5 flex-1 flex flex-col min-h-[220px]">
            <label htmlFor="yaml-textarea" className="text-xs font-medium text-ink block shrink-0">
              YAML 源码
            </label>
            <textarea
              id="yaml-textarea"
              value={yamlText}
              onChange={(e) => setYamlText(e.target.value)}
              placeholder="在此粘贴包含 requirements, variables, domains, decision_tables, state_machines 的模型 YAML..."
              className="w-full flex-1 p-3 rounded-lg border border-hairline bg-code-surface font-mono text-xs text-on-code focus:outline-none focus:ring-2 focus:ring-focus-ring leading-relaxed resize-none"
            />
          </div>

          <div className="pt-3 flex items-center justify-between border-t border-hairline shrink-0">
            <p className="text-[11px] text-muted">
              依据红线 4：新导入模型所有约束条目评审状态强制置为草稿 (draft)。
            </p>
            <div className="flex items-center gap-2">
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
                disabled={isSubmitting || !yamlText.trim()}
                className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-focus-ring flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>解析并导入模型</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
