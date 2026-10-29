---
version: 1.4
name: VeriLoop 设计规范
description: VeriLoop 工作台与演示大屏的视觉与交互规范。采用暖色编辑风标准（奶油暖白底、陶土色强调、EB Garamond 500 衬线标题、硬件加速镜面高光与呼吸动效），针对测试工作台的信息密度、六类判定结论的可区分性、离线演示与可访问性做了深度优化。根据 AGENTS.md 约定，本文件由前端 AI 自行维护与修订。前端实现必须以本文件为准。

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
  display:  { family: "'EB Garamond VL', 'Noto Serif SC', 'Songti SC', serif", weight: 500, size: 30px, lineHeight: 1.25, letterSpacing: "0" }  # 页面主标题
  heading:  { family: "'EB Garamond VL', 'Noto Serif SC', 'Songti SC', serif", weight: 500, size: 20px, lineHeight: 1.3 }                    # 区块标题、卡片标题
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

- 视觉基调参考暖色编辑风界面（奶油底色、陶土色强调、衬线标题），底稿为开源项目 VoltAgent/awesome-design-md 中的编辑风格规范（MIT 许可）。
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

1. 判定结论永远以**图标 + 中文标签 + 英文代码**三者同时出现，例如"[octagon-x 图标] 失败 FAIL"。不允许只有色块或只有颜色点。
2. `FAIL` 额外加强：列表行左侧 4px 实色竖条、图谱节点加粗描边、统计卡片中排在第一位。其他结论不加竖条。
3. 主色 `primary` 不用于任何判定结论；红色只属于 `FAIL`。
4. 统一实现为一个 `VerdictBadge` 组件和一个 `VerdictLegend` 图例组件，其他地方不得自行拼颜色。
5. 色盲检查：在浏览器开发者工具中分别模拟红绿色盲与全色盲，仅凭图标和标签仍能区分六类结论。

## 5. 字体（离线打包）

| 用途 | 字体 | 获取方式 | 说明 |
|---|---|---|---|
| 页面主标题、区块标题（英文与数字） | EB Garamond（500） | `@fontsource/eb-garamond`（OFL） | 古典衬线。按 5.1 节自定义字体名 `EB Garamond VL`，放大 12% 与中文对齐 |
| 页面主标题、区块标题（中文） | 思源宋体 Noto Serif SC（500） | `@fontsource/noto-serif-sc` | 只用于标题，字重 500（v1.0 为 600，偏重）。按 Unicode 区段拆分文件，浏览器只加载用到的部分 |
| 英文、数字、界面文字 | Inter（400 / 500 / 600） | `@fontsource-variable/inter` | 数字使用等宽数字：`font-variant-numeric: tabular-nums` |
| 中文正文 | 系统字体 PingFang SC / Microsoft YaHei | 无需打包 | 避免打包完整中文黑体（体积过大） |
| 编号、金额、代码、日志 | JetBrains Mono | `@fontsource/jetbrains-mono` | 需求编号（REQ-ORD-01）、用例编号、错误码一律等宽 |

- 字体包均为 OFL 开源许可。禁止从 Google Fonts 等在线地址加载。
- 标题字重 500，不用负字距压缩中文。正文不用衬线体。

### 5.1 EB Garamond 与中文的大小匹配

EB Garamond 的字面偏小，同字号下英文明显比中文矮。做法：在 `index.css` 中自定义一个只覆盖拉丁字符的字体名，引用 `@fontsource/eb-garamond` 包内的字体文件并放大 12%；标题字体栈把它排在思源宋体之前，中文自动落到思源宋体。

```css
@font-face {
  font-family: "EB Garamond VL";
  src: url("@fontsource/eb-garamond/files/eb-garamond-latin-500-normal.woff2") format("woff2");
  font-weight: 500;
  font-display: swap;
  size-adjust: 112%;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
```

实现后必须确认：`npm run build` 的产物 `dist/assets/` 中出现 `eb-garamond-latin-500-normal` 的 woff2 文件。若 Vite 不能解析 CSS 中的包名路径，改为指向 `node_modules` 的相对路径，或在 TypeScript 中以 `?url` 方式导入该文件后用 `FontFace` 注册，同样设置 `sizeAdjust: "112%"`。

数字、编号、金额在标题中出现时仍用等宽字体（JetBrains Mono），不用 EB Garamond 的旧式数字。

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

## 10. 状态表示（参照开源 agent 界面）

参照 Vercel AI Elements（Apache-2.0）中 `tool`、`task`、`test-results`、`shimmer` 等组件的做法，所有"进行中 / 完成 / 失败"类状态统一用以下方式表达：

1. **图标只用 lucide 线性图标**，尺寸 14–16px，颜色与文字同色或取判定结论色。**禁止使用 emoji 和 Unicode 符号（✓ ⊗ ⚡ ✨ 等）充当图标**——它们在不同系统上渲染不一致，也是"AI 生成感"的主要来源。
2. **状态徽章**：圆角胶囊，内含"图标 + 文字"，底色为浅色调或中性灰（`surface-card`），不用实色大块。
3. **进行中**：`circle-dot` 图标加慢速脉动（见第 11 节），文字写明正在做什么，例如"执行中 · TC-012"，不只写"加载中"。
4. **大模型思考中**：使用"文字微光"（text shimmer）——一条浅色光带从左到右扫过文字，例如"正在从需求文本中抽取约束"。不使用旋转的品牌标志、打字机光标或省略号跳动。
5. **可折叠的过程块**（如一次执行的步骤、一次大模型调用的输入输出）：标题行为"类型图标（中性灰）+ 名称 + 状态徽章 + 折叠箭头"，展开区用证据面板样式；参照 AI Elements 的 `tool` 组件。
6. **汇总条**：一组执行结果的汇总用细长分段进度条（PASS、FAIL 等按比例分段）加数字，参照 `test-results` 组件。
7. 文案平实：写"已完成 12 条，失败 1 条"，不写"太棒了！""✨ 智能分析完成"之类语气词。

## 11. 动效

### 11.1 原则

- 动效只用来说明**状态变化与因果关系**（新结果到达、路径被追溯、内容展开），不做装饰。
- 风格平稳：先快后慢的减速曲线，**不回弹、不过冲、不闪光**。
- 遵守 `prefers-reduced-motion`：开启时关闭所有位移与循环动画，只保留瞬时状态切换。

### 11.2 令牌

| 令牌 | 值 | 用途 |
|---|---|---|
| `ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | 所有进入、展开、位移 |
| `duration-fast` | 150ms | 悬停底色、按钮按下、焦点 |
| `duration-base` | 200ms | 徽章出现、折叠展开、主题切换 |
| `duration-slow` | 320ms | 页面与列表进入、路径描绘每段 |
| `stagger` | 40ms | 列表逐项进入的间隔，最多作用于前 8 项 |
| `shimmer` | 2s 一个周期，线性，无限循环 | 仅用于"大模型思考中" |

### 11.3 采用的开源库（全部打包进前端，离线可用）

| 库 | 许可 | 用途 |
|---|---|---|
| `motion`（原 framer-motion） | MIT | 动效引擎：进入、交错、布局过渡、文字微光 |
| `tailwindcss-animate` | MIT | 折叠展开、弹出层的 `animate-in` / `animate-out` 类（shadcn/ui 标准做法） |
| Vercel AI Elements（参照源码，按需复制组件） | Apache-2.0 | `shimmer`、`tool`、`task`、`test-results` 的结构与状态表示；复制的文件顶部保留许可声明 |
| motion-primitives（参照源码，按需复制组件） | MIT | `TextShimmer`、`AnimatedGroup`、`TextEffect` 的实现方式 |
| Magic UI（可选） | MIT | 仅 `NumberTicker`：度量卡片数字首次出现时计数到位 |

不采用：animate-ui（MIT 附加 Commons Clause 限制条款，许可不标准）；任何需要在线 API key 才能安装的组件市场。复制他人组件时，在文件顶部注明来源仓库与许可。

### 11.4 具体动效

| 场景 | 效果 | 参数 |
|---|---|---|
| 页面切换、卡片与列表进入 | 淡入 + 上移 6px，逐项交错 | `duration-slow`、`stagger` |
| 大模型抽取约束 | "文字微光"表示思考中；结果逐条淡入（每条 120ms 间隔），完成后微光消失 | `shimmer`；逐条 `duration-base` |
| 执行队列 | 进行中项 `circle-dot` 慢速脉动；完成时图标与徽章交叉淡变为判定结论 | `duration-base` |
| 判定结论出现 | 徽章从 96% 缩放至 100% 并淡入；`FAIL` 行左侧竖条由上向下展开 | `duration-base` |
| 汇总进度条 | 高阶多段微隙微光交互轨 + 独立状态胶囊集群，悬停高亮关联段落 | `duration-slow` (350ms) |
| 证据、过程块展开 | 高度展开 + 自顶部滑入 8px 并淡入；折叠箭头旋转 180° | `duration-base` |
| 追溯路径 | 选中缺陷后，"缺陷 → 用例 → 约束 → 需求"各段连线依次描出，经过的节点描边变为 `accent` | 每段 `duration-slow`，段间 120ms |
| 度量数字 | 纵向机械数轮（Kinetic Odometer Reel），各数位独立垂直弹簧翻滚对齐，字符间微交错 | 400ms，stiffness 120 / damping 18 |
| 主题切换 | 背景与文字颜色过渡 | `duration-base` |
| 悬停、按下 | 底色过渡；主按钮按下缩放到 98% | `duration-fast` |

## 12. 禁止事项

- 不出现第三方公司的名称、标志或商业字体。
- 不从 CDN 加载任何资源。
- 不写死假数据或假图表冒充完成。
- 不用大面积陶土色色块、渐变背景、玻璃拟态、霓虹发光。
- 不只用颜色表达判定结论。
- 不使用 emoji 或 Unicode 符号充当图标；不写"✨ 智能""太棒了"之类的语气文案。
- 不使用回弹、过冲、闪光、彩带、霓虹发光等动效；除"进行中"和"思考中"外不做无限循环动画。
- 不在产品界面展示设计验证数据（如对比度数值）。

## 13. 自检清单（提交 PR 前逐项确认）

- [ ] 颜色、字号、圆角、间距全部来自本文件的令牌，组件代码中没有散落的颜色值
- [ ] 六类判定结论通过 `VerdictBadge` 统一渲染，图标、中文标签、英文代码齐全
- [ ] 浅色、深色主题下逐页检查；红绿色盲与全色盲模拟下仍能区分六类结论
- [ ] 断网后刷新页面，字体与图标正常显示
- [ ] 1920×1080、1280×800、375 宽三种尺寸无横向滚动条
- [ ] 每个页面的按钮与链接可访问名称唯一
- [ ] 全部状态图标来自 lucide，界面中没有 emoji 与 Unicode 符号图标
- [ ] 开启"减少动态效果"后，没有位移与循环动画
- [ ] 标题中英文混排时，英文与中文视觉高度接近（EB Garamond 已按 5.1 节放大）

## 修订记录

| 版本 | 日期 | 变更 |
|---|---|---|
| 1.0 | 2026-10-29 | 初版 |
| 1.1 | 2026-10-29 | 标题字体改为 EB Garamond（英文，放大 12%）+ 思源宋体 500（中文）；新增第 10 节状态表示（参照开源 agent 界面，禁用 emoji 图标）与第 11 节动效（motion 等开源库） |
| 1.2 | 2026-10-29 | 暖色编辑风重塑工作台界面：纯 CSS 硬件加速镜面高光与呼吸动效（`vl-shimmer-sweep`、`vl-breathing-dot`）；新增 `ThinkingBlock` 思维链折叠组件；构建测试设计推导链、执行/靶场双栏同屏与 5 层全链路图谱；明确前端设计权属 |
| 1.3 | 2026-10-29 | 数字滚动升级为纵向机械滚轮（Kinetic Odometer Reel，单字符弹簧垂直翻滚）；SummaryBar 升级为高阶多段交互轨与独立状态胶囊集群；概览与度量页重构为主次分明的 Executive Bento 架构，彻底消除简单的并排数字平铺 |
| 1.4 | 2026-10-29 | 规范化去除非中性产品名称，类名统一为 `vl-*` 项目前缀；正式工作台页面恢复 EmptyState 空状态架构，杜绝未受控假数据；丰富示例与交互模拟集中收敛于开发环境 `/__design` 实验室预览页 |

