import React, { useState } from "react";
import { Outlet } from "react-router-dom";
import { AppSidebar } from "./AppSidebar";
import { TopBar } from "./TopBar";

/**
 * 应用主外壳布局（对齐 web/DESIGN.md 第 6 节）
 * 结构：左侧 232px 侧栏 + 顶部 56px 状态栏 + 1440px 最大内容区、24px 内边距
 */
export const AppLayout: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-canvas text-body flex flex-col md:flex-row antialiased">
      {/* 左侧导航栏（232px） */}
      <AppSidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      {/* 右侧工作区 */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-canvas">
        <TopBar onOpenSidebar={() => setIsSidebarOpen(true)} />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-6 max-w-[1440px] w-full mx-auto outline-hidden"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
};
