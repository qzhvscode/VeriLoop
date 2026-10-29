---
version: 1.0
name: VeriLoop 设计规范
description: VeriLoop 工作台与演示大屏的视觉与交互规范。暖色编辑风（奶油底、陶土色强调、衬线标题）为基调，针对测试工作台的信息密度、六类判定结论的可区分性、离线演示与可访问性做了调整。前端实现必须以本文件为准。

colors:
  light:
    canvas: "#faf9f5"            # 页面底色
    surface: "#f5f0e8"           # 侧栏、分区底色
    surface-card: "#efe9de"      # 卡片、表头
    surface-strong: "#e8e0d2"    # 选中的导航项、选中行
    hairline: "#e6dfd8"          # 1px 分隔线、输入框边框
    ink: "#141413"               # 标题、主要文字
    body: "#3d3d3a"              # 正文
    muted: "#6c6a64"             # 次要文字、说明
    primary: "#ad5a3c"           # 主操作按钮底色（白字对比度 4.88）
    primary-hover: "#93492f"
    accent: "#cc785c"            # 仅装饰：选中指示条、焦点外圈、徽标点缀；不得作为文字底色
    focus-ring: "#cc785c"
    code-surface: "#181715"      # 证据面板、代码与日志
    on-code: "#faf9f5"
  dark:
    canvas: "#1a1917"
    surface: "#1f1e1b"
    surface-card: "#252320"
    surface-strong: "#2f2c28"
    hairline: "#3a3733"
    ink: "#faf9f5"
    body: "#d9d5cc"
    muted: "#a09d96"
    primary: "#e08a6c"           # 深色下主按钮用深色文字 #1a1917
    primary-hover: "#ea9d82"
    accent: "#e08a6c"
    focus-ring: "#e08a6c"
    code-surface: "#121110"
    on-code: "#faf9f5"

verdicts:                        # 六类判定结论（ADR-005）；fg 为文字与图标色，bg 为徽章底色
  PASS:         { light: { fg: "#2e7346", bg: "#e1eee3" }, dark: { fg: "#86d19f", bg: "#1f3326" }, icon: "circle-check",    label: "通过" }
  FAIL:         { light: { fg: "#a1202d", bg: "#f7dcdc" }, dark: { fg: "#ff9b9b", bg: "#45191d" }, icon: "octagon-x",       label: "失败" }
  ERROR:        { light: { fg: "#62479a", bg: "#ebe4f6" }, dark: { fg: "#c3aef0", bg: "#2d2540" }, icon: "plug-zap",        label: "环境错误" }
  BLOCKED:      { light: { fg: "#835600", bg: "#f5e9cc" }, dark: { fg: "#efc46b", bg: "#3a2e14" }, icon: "lock",            label: "前置未满足" }
  INCONCLUSIVE: { light: { fg: "#1d6683", bg: "#dbebf2" }, dark: { fg: "#86c6e0", bg: "#18303b" }, icon: "circle-help",     label: "需求不明确" }
  SKIPPED:      { light: { fg: "#5f5d57", bg: "#ebe7e0" }, dark: { fg: "#b3afa6", bg: "#2a2926" }, icon: "circle-minus",    label: "未执行" }

typography:
  display:  { family: "'Noto Serif SC', 'Songti SC', 'SimSun', serif", weight: 600, size: 28px, lineHeight: 1.25, letterSpacing: "-0.01em" }  # 页面主标题
  heading:  { family: "'Noto Serif SC', 'Songti SC', 'SimSun', serif", weight: 600, size: 20px, lineHeight: 1.3 }                         # 区块标题、卡片标题
  title:    { family: "Inter, 'PingFang SC', 'Microsoft YaHei', sans-serif", weight: 600, size: 15px, lineHeight: 1.4 }
  body:     { family: "Inter, 'PingFang SC', 'Microsoft YaHei', sans-serif", weight: 400, size: 14px, lineHeight: 1.6 }
  small:    { family: "Inter, 'PingFang SC', 'Microsoft YaHei', sans-serif", weight: 400, size: 13px, lineHeight: 1.5 }
  label:    { family: "Inter, 'PingFang SC', 'Microsoft YaHei', sans-serif", weight: 500, size: 12px, lineHeight: 1.4 }
  mono:     { family: "'JetBrains Mono', ui-monospace, 'Cascadia Mono', monospace", weight: 400, size: 13px, lineHeight: 1.6 }

rounded: { sm: 6px, md: 8px, lg: 12px, pill: 9999px }
spacing: { 1: 4px, 2: 8px, 3: 12px, 4: 16px, 5: 24px, 6: 32px, 7: 48px }
layout:  { sidebar: 232px, sidebar-collapsed: 64px, topbar: 56px, content-max: 1440px, page-padding: 24px }
---

# VeriLoop 设计规范

## 1. 来源与边界

- 视觉基调参考暖色编辑风界面（奶油底色、陶土色强调、衬线标题），底稿为开源项目 VoltAgent/awesome-design-md 中的 `claude/DESIGN.md`（MIT 许可）。
- 我们学的是**风格**，不是品牌。界面中**不得**出现任何第三方公司的名称、标志、图形符号；不得使用 Copernicus、Tiempos、Styrene 等商业字体（全部改用第 5 节的开源字体）。
- 产品名一律为 **VeriLoop**；标志使用纯文字"VeriLoop"，可在前面加一个由本项目自行设计的简单几何图形（例如两段首尾相接的圆弧，表示"闭环"）。

## 2. 设计原则

1. **证据优先**：每个结论都能一键展开到它的依据（推导链、预期来源、执行证据）。界面上不出现无法追溯的数字。
2. **工作台密度**：原风格是营销页的大留白；我们是工作台，正文 14px、卡片内边距 16–24px、页面区块间距 24–32px。演示时靠浏览器缩放（125%）放大，不在设计里堆留白。
3. **失败最醒目**：六类判定结论中只有 `FAIL` 计为缺陷。任何列表、图谱、统计中，FAIL 都必须一眼可见，且**不只靠颜色**区分。
4. **安静的底色，克制的强调**：大面积使用奶油色和暖灰；陶土色只用于主操作和少量点缀，不用于大面积色块。
5. **离线可用**：字体、图标、图表库全部打包进前端，不从任何 CDN 加载。

## 3. 颜色

### 3.1 用法

| 令牌 | 用途 | 禁止 |
|---|---|---|
| `canvas` | 页面底色 | — |
| `surface` | 侧栏、分区背景 | — |
| `surface-card` | 卡片、表头、悬停行 | — |
| `surface-strong` | 当前导航项、选中行 | — |
| `hairline` | 1px 分隔线、输入框边框 | 不用更深的线；层次靠底色深浅 |
| `primary` | 主操作按钮（每屏最多一个）、主要链接 | 不得用于判定结论、错误提示 |
| `accent` | 选中导航项左侧 3px 指示条、焦点外圈、图谱中"当前选中节点"的描边 | 不得作为文字底色（与白字对比度不足） |
| `code-surface` | 执行证据、日志、接口响应、代码 | — |

### 3.2 对比度（已计算，WCAG 2.1）

- 浅色主题：`primary` `#ad5a3c` 上的白字为 **4.88**（达到 AA）。原风格的 `#cc785c` 白字仅 3.28，因此只作装饰色 `accent`。
- 深色主题：`primary` `#e08a6c` 上使用深色文字 `#1a1917`，对比度 **6.71**。
- 正文 `body` 在 `canvas` 上：浅色 10.34、深色 12.0；次要文字 `muted`：浅色 5.13、深色 6.49，均达到 AA。

## 4. 六类判定结论

### 4.1 配色与对比度（已计算）

| 结论 | 中文标签 | 图标（lucide） | 浅色 文字/徽章底 | 对比度 | 深色 文字/徽章底 | 对比度 |
|---|---|---|---|---|---|---|
| `PASS` | 通过 | `circle-check` | `#2e7346` / `#e1eee3` | 4.80 | `#86d19f` / `#1f3326` | 7.46 |
| `FAIL` | 失败 | `octagon-x` | `#a1202d` / `#f7dcdc` | 5.88 | `#ff9b9b` / `#45191d` | 7.39 |
| `ERROR` | 环境错误 | `plug-zap` | `#62479a` / `#ebe4f6` | 5.87 | `#c3aef0` / `#2d2540` | 7.33 |
| `BLOCKED` | 前置未满足 | `lock` | `#835600` / `#f5e9cc` | 5.28 | `#efc46b` / `#3a2e14` | 8.08 |
| `INCONCLUSIVE` | 需求不明确 | `circle-help` | `#1d6683` / `#dbebf2` | 5.24 | `#86c6e0` / `#18303b` | 7.32 |
| `SKIPPED` | 未执行 | `circle-minus` | `#5f5d57` / `#ebe7e0` | 5.34 | `#b3afa6` / `#2a2926` | 6.65 |

六种文字色两两之间的色差（CIELAB ΔE）最小为 28（INCONCLUSIVE 与 SKIPPED），远大于"明显可分"的阈值 10。`FAIL` 与主色 `primary` 的色差为 24.6（浅色）和 17.9（深色），可以区分但同属暖红，因此必须遵守 4.2 的规则。

### 4.2 规则

1. 判定结论永远以**图标 + 中文标签 + 英文代码**三者同时出现，例如"⊗ 失败 FAIL"。不允许只有色块或只有颜色点。
2. `FAIL` 额外加强：列表行左侧 4px 实色竖条、图谱节点加粗描边、统计卡片中排在第一位。其他结论不加竖条。
3. 主色 `primary` 不用于任何判定结论；红色只属于 `FAIL`。
4. 统一实现为一个 `VerdictBadge` 组件和一个 `VerdictLegend` 图例组件，其他地方不得自行拼颜色。
5. 色盲检查：在浏览器开发者工具中分别模拟红绿色盲与全色盲，仅凭图标和标签仍能区分六类结论。

## 5. 字体（离线打包）

| 用途 | 字体 | 获取方式 | 说明 |
|---|---|---|---|
| 页面主标题、区块标题 | 思源宋体 Noto Serif SC（600） | npm 包 `@fontsource/noto-serif-sc` | 只用于标题。该包按 Unicode 区段拆分文件，浏览器只加载用到的部分 |
| 英文、数字、界面文字 | Inter（400 / 500 / 600） | `@fontsource-variable/inter` | 数字使用等宽数字：`font-variant-numeric: tabular-nums` |
| 中文正文 | 系统字体 PingFang SC / Microsoft YaHei | 无需打包 | 避免打包完整中文黑体（体积过大） |
| 编号、金额、代码、日志 | JetBrains Mono | `@fontsource/jetbrains-mono` | 需求编号（REQ-ORD-01）、用例编号、错误码一律等宽 |

- 三个字体包均为 OFL 开源许可。禁止从 Google Fonts 等在线地址加载。
- 标题字重 600，不用负字距压缩中文。正文不用衬线体。

## 6. 布局

- **应用外壳**：左侧导航 232px（可折叠到 64px，只显示图标），顶部状态栏 56px，内容区最大宽度 1440px、左右内边距 24px。
- **顶部状态栏**：左侧为当前页面标题；右侧依次为"后端连接状态"、"在线 / 离线模式"标识、主题切换。连接异常时用 `ERROR` 的配色与图标显示"后端未连接"。
- **左侧导航**：六个页面，图标 + 文字；当前项用 `surface-strong` 底色加 3px `accent` 左侧竖条，并设置 `aria-current="page"`。
- **执行与判定页**：左右分栏，左侧 40%（执行进度与结果列表），右侧 60%（嵌入的被测系统画面或执行证据），中间分隔条可拖动。宽度小于 1280px 时改为上下排列。
- **断点**：≥ 1280px 为标准布局；768–1279px 侧栏默认折叠；< 768px 侧栏变为抽屉。
- **演示尺寸**：1920×1080 投影与 1280×800 笔记本都必须完整显示，不出现横向滚动条。

## 7. 组件

| 组件 | 规范 |
|---|---|
| 主按钮 | `primary` 底、白字（深色主题为深色字）、圆角 8px、高 36px、左右内边距 16px；每屏最多一个 |
| 次按钮 | `canvas` 底、`ink` 字、1px `hairline` 边框 |
| 文字按钮 | 无边框，`ink` 字，悬停加下划线 |
| 输入框 | 高 36px、圆角 8px、1px `hairline` 边框；聚焦时 2px `focus-ring` 外圈 |
| 卡片 | `surface-card` 底或 `canvas` 底加 1px `hairline` 边框，圆角 12px，内边距 16–24px，**不用阴影** |
| 表格 | 表头 `surface-card` 底、`label` 字号；行高 40px；悬停行 `surface-card`；选中行 `surface-strong`；数字列右对齐、等宽数字 |
| 徽章 | 圆角 9999px、内边距 2px 10px、`label` 字号 |
| 证据面板 | `code-surface` 底、`on-code` 字、等宽字体、圆角 12px；用于接口响应、日志、执行步骤 |
| 推导链 | 横向步骤条：需求编号 → 约束 → 方法 → 边界或等价类 → 输入 → 预期。每一步是可点击的小卡片，点击跳到对应对象；步骤之间用细箭头 |
| 追溯图节点 | 圆角 8px 卡片，左上角标类型（需求 / 约束 / 用例 / 执行 / 缺陷），用不同形状或图标区分类型，颜色只用于判定结论 |
| 空状态 | 一个线条图标、一句说明、一个引导操作；不放任何假数据 |
| 阴影 | 原则上不用；仅弹出层（下拉菜单、对话框）使用 `0 4px 16px rgba(20,20,19,0.12)` |

图标统一使用 lucide-react，线宽 1.75，尺寸 16px（行内）或 20px（导航）。

## 8. 深色主题

- 按 front matter 中 `colors.dark` 与 `verdicts.*.dark` 实现；通过 `<html class="dark">` 切换，默认跟随系统，用户选择保存在 localStorage。
- 深色主题不是简单反色：底色是暖黑（`#1a1917`），不用纯黑；主按钮用浅陶土色配深色字。
- shadcn/ui 的 CSS 变量映射：`--background`→`canvas`，`--card`→`surface-card`，`--muted`→`surface`，`--border`/`--input`→`hairline`，`--foreground`→`ink`，`--muted-foreground`→`muted`，`--primary`→`primary`，`--ring`→`focus-ring`，`--destructive`→`verdicts.FAIL.fg`。

## 9. 可访问性（硬性要求）

VeriLoop 自己的界面也要用 Playwright 按"角色 + 可访问名称"做端到端测试，因此：

1. 使用语义化元素：`nav`、`main`、`header`、`button`、`a`、`table`；表单控件都有关联的 `label`。
2. 每个按钮、链接的可访问名称在页面内**唯一且有意义**，例如"展开用例 TC-012"，不允许一排都叫"详情"。图标按钮必须有 `aria-label`。
3. 所有交互元素可用键盘操作，焦点可见（2px `focus-ring` 外圈，偏移 2px）。
4. 动画遵守 `prefers-reduced-motion`；状态变化（执行完成、出现 FAIL）同时通过 `aria-live="polite"` 区域播报文字。

## 10. 禁止事项

- 不出现第三方公司的名称、标志或商业字体。
- 不从 CDN 加载任何资源。
- 不写死假数据或假图表冒充完成。
- 不用大面积陶土色色块、渐变背景、玻璃拟态、霓虹发光。
- 不只用颜色表达判定结论。

## 11. 自检清单（提交 PR 前逐项确认）

- [ ] 颜色、字号、圆角、间距全部来自本文件的令牌，组件代码中没有散落的颜色值
- [ ] 六类判定结论通过 `VerdictBadge` 统一渲染，图标、中文标签、英文代码齐全
- [ ] 浅色、深色主题下逐页检查；红绿色盲与全色盲模拟下仍能区分六类结论
- [ ] 断网后刷新页面，字体与图标正常显示
- [ ] 1920×1080、1280×800、375 宽三种尺寸无横向滚动条
- [ ] 每个页面的按钮与链接可访问名称唯一
