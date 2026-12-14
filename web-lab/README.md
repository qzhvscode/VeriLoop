# web-lab：VeriLoop 展台（前端实验）

与主线工作台 `web/` 相互独立的第二个前端，用于演示与答辩，尝试第三方动画组件库。从 v0.4 起它也是一个完整的工作台，七步流程都能实际操作。主线前端的代码、依赖和设计都不受影响。

## 版本

| 版本 | 位置 | 风格 |
|---|---|---|
| v0.1 简洁版 | 标签 `web-lab-v0.1` | 纸色底、单一强调色、克制动画；闭环、流水线、看板、追溯四页 |
| v0.2 观测站 | 标签 `web-lab-v0.2` | 明亮底色、高饱和语义色、WebGL 与 3D；序章、闭环、追溯星图、仪表四页 |
| v0.3 实验记录本 | 提交 `fefcc1d` | 两者折中：浅色网格纸、五套字体、动画只在进场时播放一次；概览、流程、流向、报表四页 |
| v0.4 工作台 | 当前 | 沿用 v0.3 视觉；四个展示页之外新增 01–07 六个工作台页面，接入后端全部业务接口 |

## 定位

- **展示页只读，工作台可写**：I–IV 四个展示页只调用 GET 接口；01–07 工作台通过后端正式接口完成写操作，与主线 `web/` 走同一套接口，不直接碰数据库。
- **不碰故障开关**：界面不调用 TrainLab 的 `/__test__/faults`。执行时由后端按测试模式复位靶场、设定时钟。
- **数据真实**：所有数字来自后端接口，动画结束时显示的值与接口一致。
- **署名**：评审、建基线、修正结论、批准脚本需要署名，在顶栏 operator 处填写，保存在浏览器本地。
- **接口契约层** `src/api/` 复制自主线 `web/src/api`，只去掉了对主线设计令牌和 react-query 的依赖；界面全部在 web-lab 内重写。

## v0.3 页面

| 路径 | 内容 | 图表类型 |
|---|---|---|
| `/` 概览 | 追溯链画成五层轴测图层：需求、约束、用例、执行、缺陷，各标真实数量；悬停某层会抬起并说明 | 轴测分层图（取自 diagram-design 的 axonometric 类型）；点阵背景随光标起伏 |
| `/flow` 流程 | 七步按角色分泳道，连线进场时描一遍，07 回归线回到 04；点步骤看说明与当前产出 | 泳道流程图（取自 Archify 的 workflow 类型） |
| `/trace` 流向 | 需求 → 约束 → 方法 → 结论，带宽是用例数；点节点只看经过它的流 | 桑基图（d3-sankey） |
| `/report` 报表 | 报头、四个关键数字、方法学子弹图、结论华夫格（一格一条用例）、缺陷状态、口径脚注 | 子弹图、华夫格 |

## 字体

| 用途 | 字体 | 说明 |
|---|---|---|
| 标题 | Fraunces + 思源宋体 | 页面标题、关键数字、罗马序号 |
| 正文 | Outfit + 思源黑体 | 界面文字 |
| 引言与说明 | 霞鹜文楷 | 导语、口径注释、单位 |
| 编号与代码 | JetBrains Mono | 基线号、需求号、约束号 |
| 英文小标 | Instrument Serif 斜体 | 每个区块的英文副题 |

文字颜色不用纯黑：正文为深靛墨色 `rgb(30 34 72)`，次级为石板蓝，数据按对象语义色着色。字体均随 npm 包打包，不依赖外部字体服务。

## 设计取材

- **React Bits**：上表各组件，源码原样复制，保留版权头。
- **Uiverse galaxy**：斜纹进度条、主题开关（v0.1）。
- **Archify**：语义色词汇——需求、约束、用例、执行、缺陷各有固定颜色，3D 场景、星图、仪表共用（`src/lib/useStats.ts` 的 `KIND_HEX`）。
- **diagram-design**：动画只解释图、不承载缺失的信息；每处状态同时用文字或数字表达，不只靠颜色。
- **Google Stitch taste-design**：不用 emoji、不用纯黑、单一主强调色、标题左对齐的非对称首屏。Stitch 本身需要 Stitch MCP 与 Google 账号，未接入。

许可原文见 `THIRD_PARTY_NOTICES.md`。

## v0.4 工作台页面

| 路径 | 步骤 | 能做的事 | 对应接口 |
|---|---|---|---|
| `/w/requirements` | 01 需求 | 导入模型 YAML；按状态筛选需求；修订原文（已进基线的需求须挂变更请求）；标记需澄清并写问题 | `POST /models`、`GET /requirements`、`PUT /requirements/{id}`、`POST .../clarification` |
| `/w/constraints` | 02–03 约束与基线 | 按类别查看约束条目，值域、判定表、状态机画成表；逐条通过、需修改或驳回；编辑条目 JSON；校验模型；冻结基线；维护预期结果与观察量及其修改记录 | `GET /items`、`POST /reviews`、`PUT /items/{id}`、`POST /validate`、`POST /baselines`、`/outcomes`、`/observations`、`/definition-changes` |
| `/w/cases` | 04 用例与脚本 | 推导用例；按方法筛选；看输入、推导依据和预期；让大模型编译接口脚本，查看静态检查与编译记录，批准或驳回 | `POST /derivations`、`GET /test-cases`、`/scripts`、`/compilations`、`/approve`、`/reject` |
| `/w/runs` | 05 执行判定 | 发起运行（全部、按方法、指定用例；适配器或已批准脚本）；看每条执行的准备步骤、逐项比对和请求证据；修正结论 | `POST /runs`、`GET /runs`、`/executions`、`POST /executions/{id}/correction` |
| `/w/defects` | 06 缺陷与覆盖 | 按基线和状态看缺陷；写描述确认缺陷；看三类覆盖缺口并跳到对应步骤 | `GET /defects`、`POST /defects/{id}/confirm`、`GET /coverage-gaps` |
| `/w/change` | 07 变更回归 | 提变更请求；任选两条基线看差异和影响范围；一键对受影响用例发起回归运行 | `/change-requests`、`GET /diff`、`GET /impact`、`POST /runs` |

编译脚本要求后端配置大模型（`VL_LLM_*` 环境变量）；没配置时界面会显示后端返回的错误，其余功能不受影响。

## 运行

先启动 VeriLoop 后端（默认 `http://127.0.0.1:8000`，与主线 `web/` 相同；可用环境变量 `VITE_LAB_API` 改地址）。要在 05 页执行用例，还需按主线方式以测试模式启动 TrainLab（默认 8100）。然后：

```powershell
cd web-lab; npm install; npm run dev
```

浏览器打开 http://127.0.0.1:4190 。检查命令：`npm run typecheck`、`npm test`、`npm run build`。