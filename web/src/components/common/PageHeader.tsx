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
 * 页面头部组件：提供语义化 h1 标题、明确用途说明及操作槽位。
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
        "flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-border mb-6",
        className
      )}
    >
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
          {tag && (
            <span className="text-xs px-2 py-0.5 rounded-full font-mono font-medium bg-primary/10 text-primary border border-primary/20">
              {tag}
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed max-w-3xl">
          {description}
        </p>
      </div>

      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </header>
  );
};
