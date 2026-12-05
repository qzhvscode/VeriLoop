import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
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
  CircleCheck,
  PlugZap,
  CircleHelp,
} from "lucide-react";
import { useTheme } from "@/design-tokens/theme-context";
import { useHealthQuery } from "@/api/health";
import { API_BASE_URL } from "@/api/client";
import { VerdictLegend } from "@/components/common/VerdictLegend";
import { NAV_ITEMS } from "@/config/navigation";
import { cn } from "@/lib/utils";

interface TopBarProps {
  onOpenSidebar: () => void;
}

/**
 * 顶部状态栏组件（对齐 web/DESIGN.md 第 6 节）
 * 高度 56px，左侧页面标题，右侧依次展示后端连接状态（异常时用 ERROR 配色与图标）、在线/离线标识、主题切换。
 */
export const TopBar: React.FC<TopBarProps> = ({ onOpenSidebar }) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const location = useLocation();
  const { data: health, isSuccess, isFetching, refetch } = useHealthQuery();

  const [isLegendOpen, setIsLegendOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  useEffect(() => {
    if (!isHelpOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsHelpOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isHelpOpen]);

  const isConnected = isSuccess && health?.status === "ok";

  // 当前页面标题
  const currentNav = NAV_ITEMS.find((item) =>
    item.path === "/"
      ? location.pathname === "/"
      : location.pathname.startsWith(item.path)
  );
  const pageTitle = currentNav?.name ?? "工作台";

  return (
    <>
      <header className="h-14 border-b border-hairline bg-surface sticky top-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 shrink-0">
        {/* 左侧：移动端菜单按钮 + 当前页面标题（DESIGN.md: 左侧为当前页面标题） */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="打开侧边导航菜单"
            className="md:hidden p-1.5 rounded-md text-muted hover:text-ink hover:bg-surface-card shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="font-serif font-semibold text-base text-ink whitespace-nowrap truncate">
              {pageTitle}
            </span>
            <span className="hidden xl:inline text-xs text-muted font-sans whitespace-nowrap">
              · 自动化测试与全程追溯
            </span>
          </div>
        </div>

        {/* 右侧：后端连接状态 + 在线/离线标识 + 图例速查 + 主题切换 */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* 后端连接状态指示器（DESIGN.md: 连接异常时用 ERROR 的配色与图标显示"后端未连接"） */}
          <div
            role="status"
            aria-label={`后端连接状态: ${
              isConnected
                ? `后端已连接，版本 ${health?.version ?? "0.1.0"}`
                : "后端未连接（环境异常）"
            }`}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium border select-none transition-colors whitespace-nowrap shrink-0",
              isConnected
                ? "bg-[#e1eee3] text-[#2e7346] border-[#b8d7be] dark:bg-[#1f3326] dark:text-[#86d19f] dark:border-[#2d4d38]"
                : "bg-[#ebe4f6] text-[#62479a] border-[#cbbeea] dark:bg-[#2d2540] dark:text-[#c3aef0] dark:border-[#443960]"
            )}
            title={
              isConnected
                ? `后端已连接: ${API_BASE_URL} (v${health?.version ?? "0.1.0"})`
                : `后端不可达: ${API_BASE_URL}/health，请检查 FastAPI 服务`
            }
          >
            {isConnected ? (
              <>
                <CircleCheck
                  className="w-3.5 h-3.5 shrink-0 stroke-[2] animate-pulse motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span className="tabular-nums whitespace-nowrap">
                  已连接<span className="hidden sm:inline"> (v{health?.version ?? "0.1.0"})</span>
                </span>
              </>
            ) : (
              <>
                <PlugZap
                  className="w-3.5 h-3.5 shrink-0 stroke-[2]"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">后端未连接</span>
              </>
            )}

            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              aria-label="重新检查后端连接状态"
              title="点击立即重试 GET /health"
              className="p-0.5 hover:opacity-80 rounded active:scale-95 transition-transform shrink-0"
            >
              <RefreshCw
                className={cn("w-3 h-3", isFetching && "animate-spin")}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* 在线 / 离线模式徽章 */}
          <div
            role="status"
            aria-label={`运行模式: ${isConnected ? "在线模式" : "离线模式"}`}
            className={cn(
              "hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-sans border select-none whitespace-nowrap shrink-0",
              isConnected
                ? "bg-surface-card text-body border-hairline"
                : "bg-surface-strong text-muted border-hairline"
            )}
            title={
              isConnected
                ? "在线模式：API 服务就绪"
                : "离线模式：断网运行，P0 黑盒推导不依赖网络"
            }
          >
            {isConnected ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>在线</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
                <span>离线</span>
              </>
            )}
          </div>

          {/* 本页说明：当前页面的操作步骤 */}
          {currentNav && (
            <button
              type="button"
              onClick={() => setIsHelpOpen(true)}
              aria-label={`打开「${pageTitle}」页面说明`}
              aria-haspopup="dialog"
              className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-hairline text-xs font-medium text-body bg-canvas hover:bg-surface-card transition-colors whitespace-nowrap shrink-0"
            >
              <CircleHelp className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">本页说明</span>
            </button>
          )}

          {/* 判定图例速查入口按钮 */}
          <button
            type="button"
            onClick={() => setIsLegendOpen(true)}
            aria-label="打开六类判定图例速查面板"
            className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-hairline text-xs font-medium text-body bg-canvas hover:bg-surface-card transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">图例速查</span>
          </button>

          {/* 浅色/深色模式切换 */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              resolvedTheme === "dark" ? "切换为浅色模式" : "切换为深色模式"
            }
            className="p-1.5 rounded-md border border-hairline text-body bg-canvas hover:bg-surface-card transition-colors shrink-0"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="w-4 h-4 text-primary" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-ink" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {isHelpOpen && currentNav && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsHelpOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="page-help-title"
            className="relative w-full max-w-lg rounded-xl bg-canvas border border-hairline p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 id="page-help-title" className="font-serif font-semibold text-base text-ink">
                {pageTitle} · 本页说明
              </h2>
              <button
                type="button"
                autoFocus
                onClick={() => setIsHelpOpen(false)}
                aria-label="关闭本页说明"
                className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface-card"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <ol className="list-decimal pl-5 space-y-2 text-xs text-body leading-relaxed">
              {currentNav.help.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* 判定图例弹窗（移除不实 AAA 认证说明，采用规范暖色编辑风格卡片） */}
      {isLegendOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legend-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs transition-opacity"
        >
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl bg-canvas border border-hairline p-6 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-hairline mb-5">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-primary" aria-hidden="true" />
                <h2
                  id="legend-dialog-title"
                  className="font-serif font-semibold text-lg text-ink"
                >
                  Oracle 契约六类判定规范（ADR-005 · DESIGN.md）
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsLegendOpen(false)}
                aria-label="关闭判定图例说明对话框"
                className="p-1 rounded-md text-muted hover:text-ink hover:bg-surface-card"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <VerdictLegend variant="card" />

            <div className="mt-5 p-3.5 rounded-lg bg-surface border border-hairline text-xs text-body space-y-1.5">
              <p className="font-serif font-semibold text-ink">
                测试正确性与可访问性规则（web/DESIGN.md 第 4 节）：
              </p>
              <p>
                1. <strong>真实缺陷唯一性</strong>：业务缺陷统计严格只计入{" "}
                <strong className="text-[#a1202d] dark:text-[#ff9b9b]">
                  FAIL
                </strong>
                ；环境故障或超时统一判定为{" "}
                <strong className="text-[#62479a] dark:text-[#c3aef0]">
                  ERROR
                </strong>
                ，绝不将环境错误冒充为业务缺陷。
              </p>
              <p>
                2. <strong>三位一体呈现</strong>：结论永远以"图标 + 中文标签 + 英文代码"三者同时呈现，色差 ΔE ≥ 28，色盲模式下仍能稳定区分。
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
