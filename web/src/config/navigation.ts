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
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    path: "/",
    name: "项目概览",
    description: "需求覆盖率、判定汇总与最近执行",
    icon: LayoutDashboard,
  },
  {
    path: "/requirements",
    name: "需求评审",
    description: "约束模型抽取与基线人工评审",
    icon: FileCheck2,
    badge: "M1",
  },
  {
    path: "/test-design",
    name: "测试设计",
    description: "四种黑盒算法确定性推导用例",
    icon: FlaskConical,
    badge: "M1",
  },
  {
    path: "/execution",
    name: "执行与判定",
    description: "执行进度、Oracle判定与靶场同屏",
    icon: PlayCircle,
    badge: "M2",
  },
  {
    path: "/traceability",
    name: "追溯图谱",
    description: "全链路双向图谱与覆盖缺口",
    icon: Network,
    badge: "M3",
  },
  {
    path: "/impact",
    name: "影响分析",
    description: "基线变更差异、影响路径与回归",
    icon: GitCompareArrows,
    badge: "M3",
  },
  {
    path: "/metrics",
    name: "度量报告",
    description: "覆盖率、检出率与答辩实验度量",
    icon: BarChart3,
  },
];
