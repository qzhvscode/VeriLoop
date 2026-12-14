# web-lab：VeriLoop 展台（前端实验）

与主线工作台 `web/` 相互独立的第二个前端，用于演示与答辩，尝试第三方动画组件库。主线前端的代码、依赖和设计都不受影响。

## 版本

| 版本 | 位置 | 风格 |
|---|---|---|
| v0.1 简洁版 | 标签 `web-lab-v0.1` | 纸色底、单一强调色、克制动画；闭环、流水线、看板、追溯四页 |
| v0.2 观测站 | 当前 | 明亮底色、高饱和语义色、WebGL 与 3D；序章、闭环、追溯星图、仪表四页 |

## 定位

- **只读**：只调用 GET 接口，不发起推导、执行、评审或任何修改，也不调用 TrainLab 的测试接口和故障开关。
- **数据真实**：所有数字来自后端接口，动画结束时显示的值与接口一致。

## v0.2 页面

| 路径 | 内容 | 主要技术 |
|---|---|---|
| `/` 序章 | 流体背景跟随鼠标；乱码解密标题、打字机标语；规模计数；七步卡片随滚动层层堆叠，每张卡标出当前基线的真实产出 | LiquidEther、DecryptedText、TextType、Counter、ScrollStack、GradientText |
| `/loop` 闭环 | 3D 圆环上的七个工位；环上流动的每个光点是一条真实用例，颜色是最近一次运行的结论；07 → 04 的回归弧线；可旋转缩放，点工位看说明 | three.js、@react-three/fiber、drei、postprocessing |
| `/graph` 追溯星图 | 基线内所有需求的正向追溯合成一张力导向图；点节点高亮上下游整条链；连线光点从需求流向缺陷；按对象类型开关图层 | react-force-graph-2d |
| `/board` 仪表 | 需求覆盖率主环、五个方法学小环、结论光谱条、缺陷电弧卡（有未关闭缺陷时为红色） | GridScan、Counter、ElectricBorder、motion |

全局：GooeyNav 导航、ClickSpark 点击火花。

## 设计取材

- **React Bits**：上表各组件，源码原样复制，保留版权头。
- **Uiverse galaxy**：斜纹进度条、主题开关（v0.1）。
- **Archify**：语义色词汇——需求、约束、用例、执行、缺陷各有固定颜色，3D 场景、星图、仪表共用（`src/lib/useStats.ts` 的 `KIND_HEX`）。
- **diagram-design**：动画只解释图、不承载缺失的信息；每处状态同时用文字或数字表达，不只靠颜色。
- **Google Stitch taste-design**：不用 emoji、不用纯黑、单一主强调色、标题左对齐的非对称首屏。Stitch 本身需要 Stitch MCP 与 Google 账号，未接入。

许可原文见 `THIRD_PARTY_NOTICES.md`。

## 运行

先启动 VeriLoop 后端（默认 `http://127.0.0.1:8010`，可用环境变量 `VITE_LAB_API` 改地址），再：

```powershell
cd web-lab; npm install; npm run dev
```

浏览器打开 http://127.0.0.1:4190 。检查命令：`npm run typecheck`、`npm test`、`npm run build`。