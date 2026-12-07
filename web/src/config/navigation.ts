import {
  LayoutDashboard,
  FileCheck2,
  FlaskConical,
  PlayCircle,
  Network,
  GitCompareArrows,
  BarChart3,
  type LucideIcon,
} from "lucide-react";

export interface NavItemConfig {
  path: string;
  name: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
  /** 顶栏「本页说明」中显示的操作步骤 */
  help: string[];
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    path: "/",
    name: "项目概览",
    description: "需求覆盖率、判定汇总与最近执行",
    help: [
      "数据取自最近导入且已建基线的模型，显示最新基线的覆盖率、最近一次运行的判定和运行历史。",
      "只有 FAIL 计为业务缺陷；ERROR、BLOCKED 是环境或前置条件问题，不计入缺陷。",
      "没有数据时卡片显示“--”，请按 需求评审 → 测试设计 → 执行与判定 的顺序操作。",
    ],
    icon: LayoutDashboard,
  },
  {
    path: "/requirements",
    name: "需求评审",
    description: "约束模型抽取与基线人工评审",
    help: [
      "导入需求文档后，逐条评审大模型抽取的约束条目：批准、驳回或修改。",
      "对歧义需求提出澄清；全部条目处理完后可建立基线，基线封版后内容不可修改。",
      "需求变更时登记变更请求，再以旧基线为父基线建立新基线。",
    ],
    icon: FileCheck2,
    badge: "M1",
  },
  {
    path: "/test-design",
    name: "测试设计",
    description: "四种黑盒算法确定性推导用例",
    help: [
      "选择已建基线，点击推导，系统用等价类、边界值、判定表、状态迁移四种方法确定性地生成用例。",
      "在用例详情中可查看来源条目和预期结果；预期只来自模型，不来自被测系统。",
      "需要按接口脚本执行时，在“接口脚本审查”中编译、审查并批准脚本。",
    ],
    icon: FlaskConical,
    badge: "M1",
  },
  {
    path: "/execution",
    name: "执行与判定",
    description: "执行进度、Oracle判定与靶场同屏",
    help: [
      "选择已推导的基线、执行范围和执行方式，点击“发起测试运行”并在确认框中确认。",
      "运行完成后查看每条用例的判定、证据和阻塞原因；判定有误时可提交更正，原判定会保留。",
      "FAIL 会生成待确认缺陷，在“本次运行缺陷”中确认或撤销。",
    ],
    icon: PlayCircle,
    badge: "M2",
  },
  {
    path: "/traceability",
    name: "追溯图谱",
    description: "全链路双向图谱与覆盖缺口",
    help: [
      "从需求条目到用例、执行和缺陷的双向追溯，可按节点查看上下游。",
      "覆盖缺口列出没有用例或没有执行的条目，用于补充测试设计。",
    ],
    icon: Network,
    badge: "M3",
  },
  {
    path: "/impact",
    name: "影响分析",
    description: "基线变更差异、影响路径与回归",
    help: [
      "选择两个基线比较差异，查看变更条目影响到的用例。",
      "可只对受影响用例发起回归运行。",
    ],
    icon: GitCompareArrows,
    badge: "M3",
  },
  {
    path: "/metrics",
    name: "度量报告",
    description: "覆盖率、检出率与答辩实验度量",
    help: [
      "按基线和运行查看需求覆盖、方法覆盖、判定分布和缺陷统计，并与上一次运行对比。",
      "每个指标都附有计算口径，答辩数据以此页和实验原始数据为准。",
    ],
    icon: BarChart3,
  },
];
