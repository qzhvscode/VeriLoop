import React from "react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: string;
  description: string;
  tag?: string;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * 页面头部组件：衬线主标题（Noto Serif SC）、明确用途说明与操作区
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  tag,
  actions,
  className,
}) => {
  return (
    <header
      className={cn(
        "flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-hairline mb-6",
        className
      )}
    >
      <div>
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-serif font-medium text-2xl sm:text-3xl text-ink tracking-tight">
            {title}
          </h1>
          {tag && (
            <span className="text-xs px-2.5 py-0.5 rounded-full font-mono font-medium bg-surface-card text-muted border border-hairline select-none">
              {tag}
            </span>
          )}
        </div>
        <p className="text-sm text-muted mt-1.5 leading-relaxed max-w-3xl">
          {description}
        </p>
      </div>

      {actions && (
        <div className="flex items-center gap-2.5 shrink-0">{actions}</div>
      )}
    </header>
  );
};
