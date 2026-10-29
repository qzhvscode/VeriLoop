import React from "react";
import { FileCheck2, Sparkles, UserCheck, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";

/**
 * 需求评审页面（对齐 web/DESIGN.md 规范）
 * 用途：展示约束模型表格，对比大模型抽取的草稿与人工确认的版本，并提供"通过 / 修改"操作。
 */
export const RequirementsPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <PageHeader
        title="需求评审"
        description="对比大模型抽取的约束模型草稿与人工确认版本，审核字段域、业务规则与状态机，通过后形成受控需求基线。"
        tag="M1 约束抽取与评审"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              aria-label="导入需求文本（待后续任务卡接入）"
              className="h-9 px-3.5 rounded-md border border-hairline bg-canvas text-ink text-xs font-medium opacity-60 cursor-not-allowed"
            >
              导入需求文本
            </button>
            <button
              type="button"
              disabled
              aria-label="生成需求基线（待后续任务卡接入）"
              className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-xs font-semibold opacity-60 cursor-not-allowed"
            >
              生成需求基线
            </button>
          </div>
        }
      />

      {/* 预留对比布局结构：左侧草稿 vs 右侧人工基线 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 左侧：大模型抽取草稿区 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between min-h-[420px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-sm text-ink">
                  大模型抽取草稿（待评审）
                </h2>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-sm bg-surface text-muted border border-hairline">
                Pydantic 结构校验
              </span>
            </div>
            <p className="text-xs text-muted mb-4 leading-relaxed">
              展示大模型自动抽取的字段约束（类型、取值区间、精度）、业务规则与状态机定义。
            </p>
          </div>

          <EmptyState
            icon={FileCheck2}
            title="暂无抽取的约束模型草稿"
            description="大模型服务接入后，将在此展示从需求文本中解析出的结构化约束模型草稿。"
            hint="AGENTS.md 红线：大模型输出一律视为草稿，必须人工确认"
          />
        </div>

        {/* 右侧：人工确认基线与操作区 */}
        <div className="rounded-xl border border-hairline bg-surface-card p-5 sm:p-6 flex flex-col justify-between min-h-[420px]">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-hairline mb-4">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#2e7346] dark:text-[#86d19f]" aria-hidden="true" />
                <h2 className="font-serif font-semibold text-sm text-ink">
                  人工确认基线（受控版本）
                </h2>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-sm bg-[#e1eee3] text-[#2e7346] dark:bg-[#1f3326] dark:text-[#86d19f]">
                基线锁定
              </span>
            </div>
            <p className="text-xs text-muted mb-4 leading-relaxed">
              评审人员可针对每条约束执行「通过」或「修改」，锁定后作为后续黑盒算法的唯一输入源。
            </p>
          </div>

          <EmptyState
            icon={ShieldCheck}
            title="暂无已确认的需求基线"
            description="人工审核通过的模型将在此沉淀为基线版本，后续测试用例推导与变更影响分析严格以此为准。"
            hint="预期结果只来自评审通过的约束，不依赖模型猜测"
          />
        </div>
      </div>
    </div>
  );
};
