import { useEffect, useState } from "react";
import { api, type BaselineSummary, type ModelSummary } from "./api";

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
  const [status, setStatus] = useState<Source["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<ModelSummary | null>(null);
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [baselineId, setBaselineId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const models = await api.models();
        if (!alive) return;
        if (models.length === 0) {
          setStatus("empty");
          return;
        }
        const first = models[0];
        const list = await api.baselines(first.id);
        if (!alive) return;
        setModel(first);
        setBaselines(list);
        const saved = localStorage.getItem("lab-baseline");
        const keep = list.some((b) => b.id === saved) ? saved : null;
        setBaselineId(keep ?? first.latest_baseline_id ?? list.at(-1)?.id ?? null);
        setStatus(list.length > 0 ? "ready" : "empty");
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("offline");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const choose = (id: string) => {
    localStorage.setItem("lab-baseline", id);
    setBaselineId(id);
  };

  return { status, error, model, baselines, baselineId, setBaselineId: choose };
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
