import React from "react";
import { Routes, Route } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { OverviewPage } from "@/pages/OverviewPage";
import { RequirementsPage } from "@/pages/RequirementsPage";
import { TestDesignPage } from "@/pages/TestDesignPage";
import { ExecutionPage } from "@/pages/ExecutionPage";
import { TraceabilityPage } from "@/pages/TraceabilityPage";
import { ImpactAnalysisPage } from "@/pages/ImpactAnalysisPage";
import { MetricsPage } from "@/pages/MetricsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

// 仅在开发环境下动态加载设计预览页，生产环境完全剔除该模块与路由
const DesignPreviewPage = import.meta.env.DEV
  ? React.lazy(() => import("@/pages/DesignPreviewPage"))
  : null;

/**
 * 应用主路由配置
 */
export const App: React.FC = () => {
  return (
    <Routes>
      {import.meta.env.DEV && DesignPreviewPage && (
        <Route
          path="/__design"
          element={
            <React.Suspense
              fallback={
                <div className="p-8 text-center text-muted font-mono text-xs">
                  加载设计系统预览页...
                </div>
              }
            >
              <DesignPreviewPage />
            </React.Suspense>
          }
        />
      )}
      <Route path="/" element={<AppLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="requirements" element={<RequirementsPage />} />
        <Route path="test-design" element={<TestDesignPage />} />
        <Route path="execution" element={<ExecutionPage />} />
        <Route path="traceability" element={<TraceabilityPage />} />
        <Route path="impact" element={<ImpactAnalysisPage />} />
        <Route path="metrics" element={<MetricsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
};

