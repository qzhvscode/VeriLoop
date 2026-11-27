"""把 model/ 下的 PlantUML 源码渲染为 PNG，输出到 model/out/。

用法（在仓库根目录）：

    PLANTUML_JAR=<plantuml.jar 路径> python model/render.py

需要 Java 与 Graphviz。渲染结果提交到仓库，课程文档生成脚本直接引用，
因此生成 Word 时不需要安装 Java。修改 .puml 后须重新渲染并一起提交。
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

MODEL_DIR = Path(__file__).resolve().parent
OUT_DIR = MODEL_DIR / "out"


def main() -> int:
    jar = os.environ.get("PLANTUML_JAR")
    if not jar or not Path(jar).is_file():
        print("请用环境变量 PLANTUML_JAR 指定 plantuml.jar 的路径", file=sys.stderr)
        return 1
    sources = sorted(p for p in MODEL_DIR.rglob("*.puml"))
    OUT_DIR.mkdir(exist_ok=True)
    command = [
        "java",
        "-Dfile.encoding=UTF-8",
        "-jar",
        jar,
        "-charset",
        "UTF-8",
        "-tpng",
        "-o",
        str(OUT_DIR),
    ]
    result = subprocess.run([*command, *map(str, sources)], check=False)
    for source in sources:
        print(f"{source.relative_to(MODEL_DIR)} -> out/{source.stem}.png")
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())
