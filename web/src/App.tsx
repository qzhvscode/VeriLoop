import React from "react";
import { Routes, Route } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { OverviewPage } from "@/pages/OverviewPage";
import { RequirementsPage } from "@/pages/RequirementsPage";
import { TestDesignPage } from "@/pages/TestDesignPage";
import { ExecutionPage } from "@/pages/ExecutionPage";
import { TraceabilityPage } from "@/pages/TraceabilityPage";
import { MetricsPage } from "@/pages/MetricsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

/**
 * 应用主路由配置
 */
export const App: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<AppLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="requirements" element={<RequirementsPage />} />
        <Route path="test-design" element={<TestDesignPage />} />
        <Route path="execution" element={<ExecutionPage />} />
        <Route path="traceability" element={<TraceabilityPage />} />
        <Route path="metrics" element={<MetricsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
};
