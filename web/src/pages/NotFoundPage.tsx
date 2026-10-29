import React from "react";
import { Link } from "react-router-dom";
import { FileQuestion, ArrowLeft } from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";

/**
 * 404 页面
 */
export const NotFoundPage: React.FC = () => {
  return (
    <div className="py-12">
      <EmptyState
        icon={FileQuestion}
        title="404 - 页面未找到"
        description="请求的页面地址不存在或尚未开发。"
        action={
          <Link
            to="/"
            aria-label="返回项目概览首页"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors shadow-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>返回项目概览</span>
          </Link>
        }
      />
    </div>
  );
};
