# 课程文档生成工具

把 `docs/course/` 下的 Markdown 源文件生成为提交用的 Word 文件，输出到 `docs/course/dist/`。

```bash
uv run --with python-docx --with pillow python docs/course/tools/build_docx.py --seq 76 --group 303A
```

- `--seq`：学生名单中的序号（本人为 76），未知时省略，文件名中显示为 `XX`。
- `--group`：组号（本人为 303A），作业要求文件名带组号时填写，加在文件名末尾。
- `--only`：只生成指定的源文件，如 `--only 03_需求获取报告.md`。
- 文件名遵守课设要求：`序号-学号-姓名-文件类别.docx`。
- 开题报告按课程案例的表格形式排版（每个二级标题对应表格中的一个栏目）；其余文档按普通报告排版。
- 新增文档时，在脚本中的 `DOCUMENTS` 里登记源文件名、文件类别和版式。
- 插图写作独占一行的 `![图题](../../model/out/<名称>.png)`，图片由 `model/render.py` 渲染；图宽不超过版心，图题置于图下方。
- 改动 Markdown 后重新运行脚本，**不要直接改 Word 文件**，以保证源文件与提交件一致。

## 测试计划的驱动程序

`run_test_plan.py` 执行测试计划（`08b_测试计划.md`）中的白盒用例 WB 和黑盒用例 BB，比对预期并输出 JSON：

```bash
uv run python docs/course/tools/run_test_plan.py docs/course/dist/test_plan_result.json
```

预期结果按规格手工写定，不取自程序运行结果。全部一致时退出码为 0。

