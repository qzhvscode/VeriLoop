import { useEffect, useState } from "react";
import type { BaselineSummary, ModelSummary } from "../api/models";
import { useWorkbench } from "./workbench";

/**
 * 展台的数据源：第一个模型及其基线。默认选最新的基线，用户可在顶栏切换。
 */
export interface Source {
  status: "loading" | "ready" | "offline" | "empty";
  error: string | null;
  model: ModelSummary | null;
  baselines: BaselineSummary[];
  baselineId: string | null;
  setBaselineId: (id: string) => void;
}

export function useSource(): Source {
  // 展示页与工作台共用同一份模型与基线选择，写操作后自动刷新。
  const wb = useWorkbench();
  const status = wb.status === "ready" && wb.baselines.length === 0 ? "empty" : wb.status;
  return {
    status,
    error: wb.error,
    model: wb.model,
    baselines: wb.baselines,
    baselineId: wb.baselineId,
    setBaselineId: wb.setBaselineId,
  };
}

/** 通用的只读请求钩子：依赖变化时重新请求，丢弃过期响应。 */
export function useQuery<T>(load: (() => Promise<T>) | null, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!load) return;
    let alive = true;
    setLoading(true);
    setError(null);
    load()
      .then((value) => alive && setData(value))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading };
}
