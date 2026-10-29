# 课程文档生成工具

把 `docs/course/` 下的 Markdown 源文件生成为提交用的 Word 文件，输出到 `docs/course/dist/`。

```bash
uv run --with python-docx python docs/course/tools/build_docx.py --seq 15
```

- `--seq`：学生名单中的序号，未知时省略，文件名中显示为 `XX`。
- 文件名遵守课设要求：`序号-学号-姓名-文件类别.docx`。
- 开题报告按课程案例的表格形式排版（每个二级标题对应表格中的一个栏目）；其余文档按普通报告排版。
- 新增文档时，在脚本中的 `DOCUMENTS` 里登记源文件名、文件类别和版式。
- 改动 Markdown 后重新运行脚本，**不要直接改 Word 文件**，以保证源文件与提交件一致。
