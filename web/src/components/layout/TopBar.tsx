import React, { useState } from "react";
import {
  Menu,
  Sun,
  Moon,
  Wifi,
  WifiOff,
  RefreshCw,
  Info,
  X,
  BookOpen,
} from "lucide-react";
import { useTheme } from "@/design-tokens/theme-context";
import { useHealthQuery } from "@/api/health";
import { API_BASE_URL } from "@/api/client";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import { cn } from "@/lib/utils";

interface TopBarProps {
  onOpenSidebar: () => void;
}

/**
 * 顶部状态栏组件
 * 集成后端健康检查（GET /health）、在线/离线模式标识、判定图例速查与主题切换。
 */
export const TopBar: React.FC<TopBarProps> = ({ onOpenSidebar }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { data: health, isSuccess, isFetching, refetch } =
    useHealthQuery();

  const [isLegendOpen, setIsLegendOpen] = useState(false);

  const isConnected = isSuccess && health?.status === "ok";

  return (
    <>
      <header className="h-16 border-b border-border bg-card/80 backdrop-blur-md sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6">
        {/* 左侧：移动端汉堡菜单 + 平台定位 */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="打开侧边导航菜单"
            className="md:hidden p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">软件工程课程设计</span>
            <span>/</span>
            <span>自动化测试与追溯工作台</span>
          </div>
        </div>

        {/* 右侧：后端状态 + 模式标识 + 判定图例入口 + 主题切换 */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* 在线 / 离线模式徽章 */}
          <div
            role="status"
            aria-label={`运行模式: ${isConnected ? "在线模式" : "离线模式"}`}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors select-none",
              isConnected
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
            )}
            title={
              isConnected
                ? "在线模式：后端 FastAPI 服务正常通信"
                : "离线模式：断网或后端未启动，P0 功能（黑盒算法、规则评审）支持离线运行"
            }
          >
            {isConnected ? (
              <>
                <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>在线模式</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>离线模式</span>
              </>
            )}
          </div>

          {/* 后端存活状态指示器 */}
          <div
            role="status"
            aria-label={`后端连接状态: ${
              isConnected
                ? `已连接，版本 ${health?.version ?? "0.1.0"}`
                : "后端未连接"
            }`}
            className={cn(
              "hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-md border text-xs bg-muted/30",
              isConnected
                ? "border-emerald-200 dark:border-emerald-900 text-foreground"
                : "border-red-200 dark:border-red-900/60 text-muted-foreground"
            )}
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full shrink-0",
                isConnected
                  ? "bg-emerald-500 animate-pulse"
                  : "bg-red-500"
              )}
              aria-hidden="true"
            />
            <span className="font-medium">
              {isConnected
                ? `后端已连接 (v${health?.version ?? "0.1.0"})`
                : "后端未连接"}
            </span>

            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              aria-label="重新检查后端连接状态"
              title={`点击重新检查 ${API_BASE_URL}/health`}
              className="p-1 hover:text-foreground rounded transition-transform active:rotate-180"
            >
              <RefreshCw
                className={cn("w-3 h-3", isFetching && "animate-spin")}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* 图例速查弹窗触发按钮 */}
          <button
            type="button"
            onClick={() => setIsLegendOpen(true)}
            aria-label="查看六类判定结论图例与 Oracle 契约说明"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">判定图例</span>
          </button>

          {/* 浅色/深色模式切换 */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              resolvedTheme === "dark" ? "切换为浅色模式" : "切换为深色模式"
            }
            className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* 判定图例全貌对话框 / 抽屉 */}
      {isLegendOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legend-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl bg-card border border-border p-6 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-border mb-4">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-primary" aria-hidden="true" />
                <h2
                  id="legend-dialog-title"
                  className="text-lg font-bold text-foreground"
                >
                  Oracle 契约与六类判定规范（ADR-005）
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsLegendOpen(false)}
                aria-label="关闭判定图例说明对话框"
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <VerdictLegend variant="card" />

            <div className="mt-4 p-3 rounded-lg bg-muted/50 border border-border text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">
                评委审查关注点：
              </p>
              <p>
                1. <strong>真实缺陷唯一性</strong>：业务缺陷统计严格只计入{" "}
                <span className="font-mono font-bold text-red-600 dark:text-red-400">
                  FAIL
                </span>
                ，环境超时或报错计为{" "}
                <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                  ERROR
                </span>
                ，杜绝将环境错误伪造成缺陷。
              </p>
              <p>
                2. <strong>无歧义闭环</strong>：对于需求有争议或无明确预期的用例，判定为{" "}
                <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                  INCONCLUSIVE
                </span>
                ，逆向反馈至需求评审模块，形成工程闭环。
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
