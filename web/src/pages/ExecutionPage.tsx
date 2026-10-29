import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  PlayCircle,
  Play,
  RotateCcw,
  ExternalLink,
  Shield,
  Layers,
  Monitor,
  GripVertical,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { VerdictLegend } from "@/components/common/VerdictLegend";

/**
 * 执行与判定页面（对齐 web/DESIGN.md 第 6 节）
 * 规范：
 * - 左右分栏：左侧 40%（执行进度与结果列表），右侧 60%（嵌入的被测系统画面或执行证据），中间分隔条可拖动；
 * - 响应式断点：宽度小于 1280px（xl 断点）时自动改为上下排列。
 */
export const ExecutionPage: React.FC = () => {
  // 分栏比例状态（默认左侧 40%，右侧 60%）
  const [leftRatio, setLeftRatio] = useState<number>(40);
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const newRatio = Math.round((offsetX / rect.width) * 100);
    // 限制拖动范围在 25% ~ 75% 之间
    if (newRatio >= 25 && newRatio <= 75) {
      setLeftRatio(newRatio);
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    isDraggingRef.current = false;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const handleDragStart = () => {
    isDraggingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      setLeftRatio((prev) => Math.max(25, prev - 2));
    } else if (e.key === "ArrowRight") {
      setLeftRatio((prev) => Math.min(75, prev + 2));
    }
  };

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
              aria-label="启动自动化测试执行（待接入）"
              className="h-9 px-4 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold cursor-not-allowed opacity-60 flex items-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>启动自动化执行</span>
            </button>
            <button
              type="button"
              disabled
              aria-label="重置靶场与时钟（待接入）"
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium cursor-not-allowed opacity-60 flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
              <span>重置靶场</span>
            </button>
          </div>
        }
      />

      {/* 顶部六类判定结论轻量横栏 */}
      <VerdictLegend variant="bar" />

      {/* 双栏联动演示容器（< 1280px 时上下排列，>= 1280px 40%:60% 且可拖拽） */}
      <div
        ref={containerRef}
        className="flex flex-col xl:flex-row gap-0 min-h-[580px] rounded-xl border border-hairline bg-surface-card overflow-hidden"
      >
        {/* 左侧分栏：40% 默认宽度（执行队列与 Oracle 判定结果） */}
        <section
          aria-label="执行流水与判定结果列表"
          style={{ flexBasis: `${leftRatio}%` }}
          className="p-5 sm:p-6 flex flex-col justify-between overflow-y-auto bg-surface-card shrink-0"
        >
          {/* 大屏下注入 style 宽度，小屏下全宽 */}
          <div className="contents xl:block" style={{ width: "100%" }}>
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                  <h2 className="font-serif font-semibold text-sm text-ink">
                    执行队列与 Oracle 判定结果
                  </h2>
                </div>
                <span className="text-xs font-mono text-muted tabular-nums">
                  0 / 0 已完成
                </span>
              </div>

              <p className="text-xs text-muted mb-4 leading-relaxed">
                每条用例执行后输出六类判定之一；支持展开完整证据链（请求报文、靶场页面状态与
                Trace 录像）。
              </p>
            </div>

            <EmptyState
              icon={PlayCircle}
              title="尚未启动执行流水"
              description="待执行队列为空。点击「启动自动化执行」后，将在此按顺序展示用例执行流水、判定结论与断言证据。"
              hint="根据 ADR-005：仅 FAIL 计为业务缺陷，ERROR 计为环境与定位问题"
            />
          </div>
        </section>

        {/* 可拖动分隔条（DESIGN.md: 中间分隔条可拖动，仅在 >= 1280px 大屏显示） */}
        <div
          role="separator"
          tabIndex={0}
          aria-valuenow={leftRatio}
          aria-valuemin={25}
          aria-valuemax={75}
          aria-label="拖动调整执行列表与靶场视口宽度比例"
          onMouseDown={handleDragStart}
          onKeyDown={handleKeyDown}
          className="hidden xl:flex w-2.5 items-center justify-center bg-hairline/60 hover:bg-accent/40 active:bg-accent cursor-col-resize select-none transition-colors group"
          title="左右拖动以调节分栏比例"
        >
          <GripVertical
            className="w-3.5 h-3.5 text-muted group-hover:text-ink transition-colors"
            aria-hidden="true"
          />
        </div>

        {/* 右侧分栏：60% 默认宽度（嵌入的被测系统 TrainLab 画面） */}
        <section
          aria-label="TrainLab 靶场同屏嵌入视口"
          className="flex-1 p-5 sm:p-6 flex flex-col justify-between bg-canvas border-t xl:border-t-0 xl:border-l border-hairline"
        >
          <div>
            {/* 模拟浏览器顶栏 */}
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-sm text-ink">
                  被测系统同屏演示（TrainLab 靶场）
                </h2>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
                <span className="w-2 h-2 rounded-full bg-[#2e7346] dark:bg-[#86d19f]" aria-hidden="true" />
                <span>:8100 靶场</span>
              </div>
            </div>

            {/* 靶场地址模拟栏 */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface border border-hairline text-xs font-mono text-muted mb-4">
              <Shield className="w-3.5 h-3.5 text-[#2e7346] dark:text-[#86d19f] shrink-0" aria-hidden="true" />
              <span className="truncate flex-1">http://127.0.0.1:8100/trainlab</span>
              <ExternalLink className="w-3 h-3 shrink-0 opacity-60" aria-hidden="true" />
            </div>

            <p className="text-xs text-muted mb-4 leading-relaxed">
              预留 iframe / 实时画面嵌入区域，现场答辩时直观展示
              VeriLoop 操作 TrainLab 订票、退票以及触发故障开关的过程。
            </p>
          </div>

          <EmptyState
            icon={Monitor}
            title="靶场页面同屏视口待挂载"
            description="后续任务卡将在此直接嵌入 TrainLab 靶场交互视口，测试执行时两侧同屏联动演示。"
            hint="可控时钟与 6 项故障开关支持现场联动检验"
          />
        </section>
      </div>
    </div>
  );
};
