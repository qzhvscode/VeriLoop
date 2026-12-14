# web-lab：VeriLoop 展台（前端实验）

与主线工作台 `web/` 相互独立的第二个前端，用来尝试第三方动画组件库能否为演示和答辩所用。主线前端的代码、依赖和设计都不受影响。

## 定位

- **只读**：只调用 GET 接口，不发起推导、执行、评审或任何修改，也不调用 TrainLab 的测试接口和故障开关。
- **讲清楚闭环**：面向答辩和演示，不替代工作台的日常操作。
- **数据真实**：所有数字来自后端接口。动画只负责过渡，结束时显示的值与接口一致（`src/lib/format.ts` 有单元测试）。

## 页面

| 路径 | 内容 | 用到的组件 |
|---|---|---|
| `/` | 七步闭环与当前模型的规模 | Aurora、BlurText、ShinyText、SpotlightCard、AnimatedContent、CountUp |
| `/flow` | 需求流水线：数据包依次经过七个工位，每个工位标出当前基线的实际产出；07 经回路回到 04 | motion、SVG |
| `/board` | 选定基线和测试运行的需求覆盖率、方法学覆盖率、判定结论、缺陷 | CountUp、SpotlightCard |
| `/trace` | 选一条需求，按需求、约束、用例、执行、缺陷分列显示正向追溯结果 | motion 逐项进场 |

顶栏可以切换基线和深浅主题，选择保存在浏览器本地。

## 组件来源

- React Bits（DavidHDev/react-bits，MIT + Commons Clause）：CountUp、BlurText、ShinyText、SpotlightCard。除 motion 外允许 gsap 与原生 WebGL；WebGL 背景只放在首页，工作页面不放持续动画。
- Uiverse.io galaxy（MIT）：斜纹进度条、主题开关。
- 许可原文见 `THIRD_PARTY_NOTICES.md`。

## 配色与图表

- 借鉴 Archify（tt-a1i/archify）的语义色词汇：需求、约束、用例、执行、缺陷五类对象各有固定颜色（`--k-req` 等），流水线、追溯页、图例共用。
- 借鉴 diagram-design（cathrynlavery/diagram-design）的图表原则：单一强调色（`--signal`，朱橙）、无阴影、文字写在图内、图例紧跟图表。
- Google Stitch skills 需要 Stitch MCP 和 Google 账号，本目录未接入；其 DESIGN.md 设计令牌写法可在后续把 `index.css` 变量导出成设计文档时采用。

## 约束

- 所有动画遵守系统的"减少动态效果"设置：React Bits 组件自带判断，其余动画由 `MotionConfig reducedMotion="user"` 统一处理，进度条在 CSS 中停用动画。
- 颜色只在 `src/index.css` 的变量中定义，深浅主题共用一套组件。
- 界面不使用 emoji 和 Unicode 符号作图标。
- 主要操作可用键盘完成：导航、基线和运行选择、需求列表、主题开关。

## 运行

先启动 VeriLoop 后端（默认 `http://127.0.0.1:8010`，可用环境变量 `VITE_LAB_API` 改地址），再：

```powershell
cd web-lab; npm install; npm run dev
```

浏览器打开 http://127.0.0.1:4190 。检查命令：`npm run typecheck`、`npm test`、`npm run build`。
