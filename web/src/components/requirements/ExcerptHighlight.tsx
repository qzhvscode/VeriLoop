import React from "react";
import { Quote } from "lucide-react";

interface ExcerptHighlightProps {
  fullText: string;
  excerpt?: string;
  className?: string;
}

/**
 * 需求原文与 excerpt 片段的高亮对照组件
 * 在需求文本中精准高亮支撑当前约束的原文句子，辅助人工核验
 */
export const ExcerptHighlight: React.FC<ExcerptHighlightProps> = ({
  fullText,
  excerpt,
  className = "",
}) => {
  if (!excerpt || !excerpt.trim()) {
    return <p className={`text-sm text-ink leading-relaxed whitespace-pre-wrap ${className}`}>{fullText}</p>;
  }

  const cleanExcerpt = excerpt.trim();
  const index = fullText.indexOf(cleanExcerpt);

  if (index === -1) {
    // 若未能字面完全匹配，则直接呈现完整文本并在下方附上摘录引言
    return (
      <div className={`space-y-3 ${className}`}>
        <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">{fullText}</p>
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-surface border border-hairline text-xs text-muted">
          <Quote className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <span className="font-semibold text-ink">约束引用的原文摘录 (excerpt)：</span>
            <span className="italic ml-1">“{cleanExcerpt}”</span>
          </div>
        </div>
      </div>
    );
  }

  const before = fullText.slice(0, index);
  const match = fullText.slice(index, index + cleanExcerpt.length);
  const after = fullText.slice(index + cleanExcerpt.length);

  return (
    <div className={`space-y-2 ${className}`}>
      <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
        {before}
        <mark
          className="bg-primary/15 text-ink dark:bg-primary/25 rounded px-1 py-0.5 font-medium underline decoration-primary decoration-1 underline-offset-4"
          title="当前约束条目精化的核心原文片段"
        >
          {match}
        </mark>
        {after}
      </p>
      <div className="flex items-center gap-1.5 text-[11px] text-muted">
        <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
        <span>下划高亮部分为当前选中约束条目的支撑依据 (excerpt)</span>
      </div>
    </div>
  );
};
