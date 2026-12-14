import { getTestCases, type DerivedCase } from "../api/cases";
import { listMethods, type CustomMethod } from "../api/custom";
import { listDefects, type Defect } from "../api/defects";
import { getBaselineMetrics, type MetricsResponse } from "../api/metrics";
import { getBaseline, getModel, listChangeRequests, type BaselineResponse, type BaselineSummary, type ChangeRequest, type ModelResponse } from "../api/models";
import { getRunExecutions, listBaselineRuns, type ExecutionRecord, type TestRun } from "../api/runs";
import { getBaselineCoverageGaps, getBaselineImpact, type CoverageGaps, type ImpactResponse } from "../api/trace";

/**
 * 报告、图表、解读共用的一份数据：一条基线 + 选定的一次运行，全部来自后端接口。
 * 所有派生数字都在前端由这些原始数据计算，不另行估计。
 */
export interface ReportData {
  modelId: string;
  baseline: BaselineResponse;
  summary: BaselineSummary | null;
  model: ModelResponse;
  cases: DerivedCase[];
  runs: TestRun[];
  run: TestRun | null;
  executions: ExecutionRecord[];
  /** 每次运行的执行记录，按开始时间排序（趋势与回放用） */
  runExecutions: Record<string, ExecutionRecord[]>;
  metrics: MetricsResponse;
  designMetrics: MetricsResponse;
  defects: Defect[];
  gaps: CoverageGaps;
  methods: CustomMethod[];
  changeRequests: ChangeRequest[];
  impact: ImpactResponse | null;
  loadedAt: string;
}

export async function loadReportData(
  modelId: string,
  baselineId: string,
  baselines: BaselineSummary[],
  runId?: string | null,
): Promise<ReportData> {
  const [baseline, model, cases, runsRaw, defects, gaps, methods, changeRequests, designMetrics] = await Promise.all([
    getBaseline(baselineId),
    getModel(modelId),
    getTestCases(baselineId),
    listBaselineRuns(baselineId),
    listDefects({ baseline_id: baselineId }),
    getBaselineCoverageGaps(baselineId),
    listMethods(modelId).catch(() => [] as CustomMethod[]),
    listChangeRequests(modelId),
    getBaselineMetrics(baselineId),
  ]);
  const runs = runsRaw.slice().sort((a, b) => a.started_at.localeCompare(b.started_at));
  const run = (runId ? runs.find((r) => r.id === runId) : null) ?? runs.filter((r) => r.status === "finished").at(-1) ?? runs.at(-1) ?? null;
  const execLists = await Promise.all(runs.map((r) => getRunExecutions(r.id)));
  const runExecutions = Object.fromEntries(runs.map((r, i) => [r.id, execLists[i]]));
  const metrics = run ? await getBaselineMetrics(baselineId, run.id) : designMetrics;
  const parent = baseline.parent;
  const impact = parent ? await getBaselineImpact(baselineId, { against: parent }).catch(() => null) : null;
  return {
    modelId,
    baseline,
    summary: baselines.find((b) => b.id === baselineId) ?? null,
    model,
    cases,
    runs,
    run,
    executions: run ? runExecutions[run.id] : [],
    runExecutions,
    metrics,
    designMetrics,
    defects,
    gaps,
    methods,
    changeRequests,
    impact,
    loadedAt: new Date().toISOString(),
  };
}

export const verdictOf = (e: ExecutionRecord) => e.corrected_verdict ?? e.verdict ?? "pending";
export const customOf = (c: DerivedCase) => (c.test_case.derivation as Record<string, unknown> | undefined)?.custom_method as string | undefined;
export const methodLabel = (c: DerivedCase) => {
  const k = customOf(c);
  return k ? `X.${k}` : c.test_case.method;
};
