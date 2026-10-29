import React, { useState } from "react";
import { Outlet } from "react-router-dom";
import { AppSidebar } from "./AppSidebar";
import { TopBar } from "./TopBar";

/**
 * 应用主外壳布局：左侧导航 + 顶部状态栏 + 语义化主内容区
 */
export const AppLayout: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row antialiased">
      {/* 左侧导航栏 */}
      <AppSidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      {/* 右侧主体工作区 */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopBar onOpenSidebar={() => setIsSidebarOpen(true)} />

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto outline-hidden"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
};
