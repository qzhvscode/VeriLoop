import React from "react";
import {
  PlayCircle,
  Play,
  RotateCcw,
  ExternalLink,
  Shield,
  Layers,
  Monitor,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictLegend } from "@/components/common/VerdictLegend";

/**
 * 执行与判定页面
 * 用途：左侧展示执行进度与判定结果（可展开证据），右侧嵌入 TrainLab 靶场页面，两边同屏联动演示。
 */
export const ExecutionPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="执行与判定"
        description="运行确定性测试执行器，严格依据 ADR-005 输出六类判定结论，并与右侧 TrainLab 靶场同屏联动演示。"
        tag="M2 证据判定引擎"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              aria-label="开始全量执行（待接入）"
              className="px-3.5 py-1.5 rounded-lg bg-primary/40 text-primary-foreground text-xs font-semibold cursor-not-allowed flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>启动自动化执行</span>
            </button>
            <button
              type="button"
              disabled
              aria-label="重置靶场与时钟（待接入）"
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground bg-muted/30 cursor-not-allowed flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>重置靶场</span>
            </button>
          </div>
        }
      />

      {/* 顶部判定规范轻量栏 */}
      <VerdictLegend variant="bar" />

      {/* 核心双栏同屏演示布局（专为答辩演示设计） */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[580px]">
        {/* 左侧分栏 (lg:col-span-7)：执行流水、判定结论与证据展开区 */}
        <section
          aria-label="执行进度与判定结果分栏"
          className="lg:col-span-7 rounded-xl border border-border bg-card p-5 flex flex-col justify-between shadow-xs"
        >
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-foreground">
                  执行队列与 Oracle 判定结果
                </h2>
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                0 / 0 用例完成
              </span>
            </div>

            <p className="text-xs text-muted-foreground mb-4">
              每条用例执行后输出六类判定之一；点击可展开完整证据链（请求报文、靶场页面状态与
              Playwright Trace 录像）。
            </p>
          </div>

          <EmptyState
            icon={PlayCircle}
            title="尚未启动执行流水"
            description="待执行队列为空。点击上方「启动自动化执行」后，将在此按顺序展示用例执行流水、判定结论与断言证据。"
            hint="根据 ADR-005：仅 FAIL 计为业务缺陷，ERROR 计为环境与定位问题"
          />
        </section>

        {/* 右侧分栏 (lg:col-span-5)：TrainLab 靶场同屏嵌入展示区 */}
        <section
          aria-label="TrainLab 靶场同屏嵌入展示区分栏"
          className="lg:col-span-5 rounded-xl border border-border bg-card p-5 flex flex-col justify-between shadow-xs"
        >
          <div>
            {/* 模拟浏览器顶栏 */}
            <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-foreground">
                  被测系统同屏演示（TrainLab 靶场）
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
                <span className="text-[11px] font-mono text-muted-foreground">
                  :8100
                </span>
              </div>
            </div>

            {/* 靶场地址模拟栏 */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted/60 border border-border/80 text-xs font-mono text-muted-foreground mb-4">
              <Shield className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span className="truncate flex-1">http://127.0.0.1:8100/trainlab</span>
              <ExternalLink className="w-3 h-3 shrink-0 opacity-60" aria-hidden="true" />
            </div>

            <p className="text-xs text-muted-foreground mb-4">
              预留 iframe / 实时画面嵌入区域，现场答辩时可清晰演示
              VeriLoop 操作 TrainLab 订票、退票以及触发故障开关的过程。
            </p>
          </div>

          <EmptyState
            icon={Monitor}
            title="靶场页面同屏视口待挂载"
            description="后续卡将在此直接挂载 TrainLab 交互视口，测试执行时两边实时联动演示。"
            hint="可控时钟与 6 项故障开关支持现场拨动检验"
          />
        </section>
      </div>
    </div>
  );
};
