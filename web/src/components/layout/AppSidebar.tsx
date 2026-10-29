import React from "react";
import { NavLink } from "react-router-dom";
import { RotateCcw, X } from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import { cn } from "@/lib/utils";

interface AppSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * 应用左侧主导航组件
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

      {/* 侧边栏主体 */}
      <aside
        id="app-sidebar"
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 w-64 bg-card border-r border-border flex flex-col transition-transform duration-200 ease-in-out md:translate-x-0 md:static md:z-30",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* 顶部品牌区 */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold shadow-xs">
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-base tracking-tight text-foreground font-mono">
                  VeriLoop
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-muted text-muted-foreground border border-border">
                  v0.1.0
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-tight truncate">
                全链路可追溯测试平台
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭侧边导航菜单"
            className="md:hidden p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* 导航菜单区 */}
        <nav
          aria-label="主功能导航"
          className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
        >
          <div className="px-3 pb-2 text-[11px] font-semibold text-muted-foreground tracking-wider uppercase">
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
                    "flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors group",
                    isActive
                      ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={cn(
                          "w-4 h-4 shrink-0 transition-transform group-hover:scale-105",
                          isActive
                            ? "text-primary-foreground"
                            : "text-muted-foreground group-hover:text-foreground"
                        )}
                        aria-hidden="true"
                      />
                      <div className="truncate">
                        <span className="block truncate">{item.name}</span>
                      </div>
                    </div>

                    {item.badge && (
                      <span
                        className={cn(
                          "text-[10px] font-mono px-1.5 py-0.5 rounded text-xs font-semibold",
                          isActive
                            ? "bg-white/20 text-primary-foreground"
                            : "bg-muted text-muted-foreground"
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

        {/* 底部课程与被测靶场提示 */}
        <div className="p-4 border-t border-border bg-card/50">
          <div className="p-2.5 rounded-lg border border-border/80 bg-muted/40 text-xs">
            <div className="flex items-center justify-between font-semibold text-foreground mb-1">
              <span>被测靶场</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-mono">
                TrainLab
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-normal">
              铁路客票订票退票子系统 · 预埋 6 项故障开关
            </p>
          </div>
        </div>
      </aside>
    </>
  );
};
