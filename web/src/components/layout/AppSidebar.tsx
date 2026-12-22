import React from "react";
import { NavLink } from "react-router-dom";
import { X, Palette } from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { version } from "../../../package.json";

interface AppSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * 侧边导航栏（对齐 web/DESIGN.md 第 6 节：宽度 232px，3px accent 左侧指示条）
 */
export const AppSidebar: React.FC<AppSidebarProps> = ({ isOpen, onClose }) => {
  return (
    <>
      {/* 移动端遮罩层 */}
      {isOpen && (
        <div
          role="presentation"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden transition-opacity"
        />
      )}

      {/* 侧边栏主体：232px 宽度，surface 暖色底色 */}
      <aside
        id="app-sidebar"
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 w-[232px] bg-surface border-r border-hairline flex flex-col transition-transform duration-200 ease-in-out md:translate-x-0 md:static md:z-30 shrink-0",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* 顶部品牌区：高度 56px */}
        <div className="h-14 flex items-center justify-between px-4 border-b border-hairline">
          <div className="flex items-center gap-2.5">
            {/* 项目几何闭环标志（两段相接圆弧，表示 VeriLoop） */}
            <div className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-xs">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 stroke-current fill-none"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 12a8 8 0 0 1 14.93-4" />
                <path d="M20 12a8 8 0 0 1-14.93 4" />
                <path d="M19 4v4h-4" />
                <path d="M5 20v-4h4" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-serif font-bold text-base tracking-tight text-ink">
                  VeriLoop
                </span>
                <span className="text-[10px] font-mono px-1 py-0.2 rounded-sm bg-surface-card text-muted border border-hairline">
                  v{version}
                </span>
              </div>
              <p className="text-[11px] text-muted leading-tight truncate">
                全链路可追溯测试平台
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭侧边导航菜单"
            className="md:hidden p-1.5 rounded-md text-muted hover:text-ink hover:bg-surface-card"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 导航菜单区 */}
        <nav
          aria-label="主功能导航"
          className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto"
        >
          <div className="px-2.5 pb-2 text-[11px] font-semibold text-muted tracking-wider uppercase font-sans">
            工作台模块
          </div>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onClose}
                aria-label={`导航至${item.name}`}
                className={({ isActive }) =>
                  cn(
                    "flex items-center justify-between px-3 py-2 rounded-md text-sm transition-colors group relative",
                    isActive
                      ? "bg-surface-strong text-ink font-semibold border-l-[3px] border-l-accent pl-[9px]"
                      : "text-muted hover:text-ink hover:bg-surface-card"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={cn(
                          "w-4 h-4 shrink-0 transition-transform group-hover:scale-105",
                          isActive
                            ? "text-primary"
                            : "text-muted group-hover:text-ink"
                        )}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.name}</span>
                    </div>

                    {item.badge && (
                      <span
                        className={cn(
                          "text-[10px] font-mono px-1.5 py-0.2 rounded-sm font-semibold",
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-surface-card text-muted border border-hairline"
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* DEV 模式下快捷访问设计与动效实验室 */}
        {import.meta.env.DEV && (
          <div className="px-2.5 pb-2">
            <NavLink
              to="/__design"
              onClick={onClose}
              aria-label="打开设计系统与动效实验室"
              className={({ isActive }) =>
                cn(
                  "flex items-center justify-between px-3 py-2 rounded-md text-xs transition-colors",
                  isActive
                    ? "bg-surface-strong text-ink font-semibold border-l-[3px] border-l-accent pl-[9px]"
                    : "text-muted hover:text-ink hover:bg-surface-card"
                )
              }
            >
              <div className="flex items-center gap-2.5">
                <Palette className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                <span className="truncate">设计实验室</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-primary/10 text-primary border border-primary/20">
                DEV
              </span>
            </NavLink>
          </div>
        )}

        {/* 底部课程与被测靶场提示 */}
        <div className="p-3 border-t border-hairline bg-surface">
          <div className="p-2.5 rounded-lg border border-hairline bg-surface-card text-xs">
            <div className="flex items-center justify-between font-semibold text-ink mb-1">
              <span className="font-serif">被测靶场</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-[#e1eee3] text-[#2e7346] dark:bg-[#1f3326] dark:text-[#86d19f] font-mono">
                TrainLab
              </span>
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              客票订退系统 · 预埋 6 故障开关
            </p>
          </div>
        </div>
      </aside>
    </>
  );
};
