import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { listBaselines, listModels, type BaselineSummary, type ModelSummary } from "../api/models";

/**
 * 工作台全局状态：当前模型、当前基线、操作人姓名，以及一个"数据版本号"。
 * 任何写操作成功后调用 bump()，各页面据此重新拉取数据。
 */
interface Workbench {
  status: "loading" | "ready" | "empty" | "offline";
  error: string | null;
  models: ModelSummary[];
  model: ModelSummary | null;
  setModelId: (id: string) => void;
  baselines: BaselineSummary[];
  baselineId: string | null;
  setBaselineId: (id: string) => void;
  operator: string;
  setOperator: (name: string) => void;
  version: number;
  bump: () => void;
}

const Ctx = createContext<Workbench | null>(null);

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Workbench["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [modelId, setModelIdState] = useState<string | null>(localStorage.getItem("wb-model"));
  const [baselines, setBaselines] = useState<BaselineSummary[]>([]);
  const [baselineId, setBaselineIdState] = useState<string | null>(localStorage.getItem("lab-baseline"));
  const [operator, setOperatorState] = useState(localStorage.getItem("wb-operator") ?? "");
  const [version, setVersion] = useState(0);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const ms = await listModels();
        if (!alive) return;
        setModels(ms);
        if (ms.length === 0) {
          setStatus("empty");
          return;
        }
        const current = ms.find((m) => m.id === modelId) ?? ms[ms.length - 1];
        if (current.id !== modelId) setModelIdState(current.id);
        const bs = await listBaselines(current.id);
        if (!alive) return;
        setBaselines(bs);
        setBaselineIdState((cur) => (bs.some((b) => b.id === cur) ? cur : current.latest_baseline_id ?? bs.at(-1)?.id ?? null));
        setStatus("ready");
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("offline");
      }
    })();
    return () => {
      alive = false;
    };
  }, [modelId, version]);

  const value: Workbench = {
    status,
    error,
    models,
    model: models.find((m) => m.id === modelId) ?? null,
    setModelId: (id) => {
      localStorage.setItem("wb-model", id);
      setModelIdState(id);
    },
    baselines,
    baselineId,
    setBaselineId: (id) => {
      localStorage.setItem("lab-baseline", id);
      setBaselineIdState(id);
    },
    operator,
    setOperator: (name) => {
      localStorage.setItem("wb-operator", name);
      setOperatorState(name);
    },
    version,
    bump,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkbench() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkbench outside provider");
  return v;
}

/** 依赖数据版本号的只读请求 */
export function useLoad<T>(load: (() => Promise<T>) | null, deps: unknown[]) {
  const { version } = useWorkbench();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!load) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    load()
      .then((v) => alive && setData(v))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}
