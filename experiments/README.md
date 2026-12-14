# 实验支持脚本（T16.5）

规程见 `docs/experiments/实验方案.md`。本目录的脚本不属于产品功能，只产出原始数据。

## 约束

- 脚本的所有 HTTP 请求都经过 `vlexp.guarded_client`：访问 `/__test__/faults` 时直接报错，不会发出请求。故障开关由负责人在自己的终端里手工开关。
- 结果文件名中只写轮次序号，例如 `2026-12-08-A-3.json`，不写故障编号。轮次和故障的对应关系只记在负责人的记录表里。
- 原始数据不覆盖：目标文件已存在时，脚本拒绝写入。
- 是否检出故障，由负责人对照真值清单判断。汇总脚本只按实验方案第 2.4 节机械筛出“候选”。

## 环境

| 变量 | 用途 |
|---|---|
| `VERILOOP_API_URL` | VeriLoop API，默认 `http://127.0.0.1:8000` |
| `VERILOOP_TRAINLAB_URL` | E1 B 组在进程内运行时使用的靶场。须与 API 使用的靶场是同一实例 |
| `VL_LLM_*` | E1 B 组生成用例时使用（ADR-006）。E2 编译使用 API 进程自己的配置 |
| `VERILOOP_EXPERIMENT_RESULTS` | 演练时把结果写到临时目录。正式实验不设置，默认写到 `experiments/results` |

E1 使用独立的干净实例与故障实例，两个实例分别使用不同的 TrainLab 数据库。
仅在故障实例的启动环境中同时设置 `TRAINLAB_TEST_MODE=1` 和
`TRAINLAB_PRESERVE_FAULTS_ON_RESET=1`。负责人手工设置的开关会在用例间复位时保留。
故障轮次中，确保 A 组使用的 API 进程和 B 组脚本都指向同一个故障实例。

## E1

```powershell
uv run python experiments/e1_generate.py --baseline TL-B1
uv run python experiments/e1_run.py --group A --baseline TL-B1 --round clean
uv run python experiments/e1_run.py --group B --baseline TL-B1 --round clean --generation experiments/results/E1/<日期>-B-generation.json
# 负责人开启第 i 个故障后，把两个 --round 改为 i 再各运行一次
uv run python experiments/e1_summary.py --date <日期>
```

- **B 组生成**：给大模型的输入只有三项：需求原文、观察量词表、输入变量词表（编号、类型、单位、含义）。输出逐条校验，不合格的计入无效用例，不做修补。
- **B 组执行**：
  - 输入变量必须恰好对应一个字段域。B 组用例按这个字段域分派，与 A 组共用同一个 `TrainLabTarget`、`Executor` 和 M2 判定。
  - 对应不上的用例记为“执行器不支持”，与无效用例分开统计。
  - B 组用例的需澄清需求集合取空集。

## E2

```powershell
uv run python experiments/e2_compile.py --baseline TL-B1
# 负责人在「测试设计 → 接口脚本审查」中逐条批准或驳回
uv run python experiments/e2_run.py --baseline TL-B1 --times 10
uv run python experiments/e2_summary.py --date <日期>
```

用例集固定为运行开始时已有批准脚本的用例，两种执行器使用同一份用例集。

## 测试

`experiments/tests` 已加入 pytest 的 testpaths，覆盖以下内容：
- 故障开关拦截；
- B 组输入不含划分和预期；
- 无效用例的各种情形；
- B 组用例在真实 TrainLab 上经同一执行器得出 PASS 和 FAIL；
- 汇总口径；
- 原始数据不覆盖。
