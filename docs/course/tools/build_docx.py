"""把 docs/course/ 下的 Markdown 课程文档生成为 Word 文件。

用法（在仓库根目录）：

    uv run --with python-docx --with pillow python docs/course/tools/build_docx.py --seq 15

生成结果写入 docs/course/dist/，文件名遵守课设要求"序号-学号-姓名-文件类别"，
作业要求带组号时加"-组号"。
只支持本仓库课程文档用到的 Markdown 子集：标题、段落、无序/有序列表、表格、
代码块、加粗与行内代码，以及独占一行的插图 `![图题](相对路径)`。
插图引用 model/out/ 下由 model/render.py 渲染好的 PNG。
"""

from __future__ import annotations

import argparse
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

COURSE_DIR = Path(__file__).resolve().parents[1]
DIST_DIR = COURSE_DIR / "dist"
STUDENT_ID = "162430311"
STUDENT_NAME = "钱梓恒"

BODY_FONT = "宋体"
HEADING_FONT = "黑体"
CODE_FONT = "Consolas"
BODY_SIZE = Pt(12)  # 小四
TABLE_SIZE = Pt(10.5)  # 五号

DOCUMENTS = {
    "01_开题报告.md": ("开题报告", "form"),
    "02_项目计划.md": ("项目计划", "report"),
    "03_需求获取报告.md": ("软件需求说明书", "report"),
    "04_需求分析报告.md": ("需求分析报告", "report"),
    "05_概要设计说明书.md": ("概要设计说明书", "report"),
    "05a_软件设计说明书.md": ("软件设计说明书", "report"),
    "06_数据库设计说明书.md": ("数据库设计说明书", "report"),
    "07_详细设计说明书.md": ("详细设计说明书", "report"),
    "08_系统测试计划.md": ("系统测试计划", "report"),
    "08b_测试计划.md": ("测试计划", "report"),
    "09_用户手册.md": ("用户手册", "report"),
    "10_结项报告.md": ("结项报告", "report"),
}
FIGURE_MAX_CM = 15.0  # 版心宽度
FIGURE_MAX_HEIGHT_CM = 21.0
FIGURE_DEFAULT_DPI = 180  # 与 model/style.iuml 的 skinparam dpi 一致


# ---------------------------------------------------------------- Markdown 解析


@dataclass
class Block:
    kind: str  # heading / para / bullet / number / table / code / figure
    text: str = ""
    level: int = 0
    rows: list[list[str]] = field(default_factory=list)


def parse_markdown(source: str) -> list[Block]:
    """把 Markdown 文本切分为块序列。"""
    source = re.sub(r"<!--.*?-->", "", source, flags=re.S)
    lines = source.splitlines()
    blocks: list[Block] = []
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if not line.strip():
            i += 1
            continue
        if line.startswith("```"):
            body = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                body.append(lines[i])
                i += 1
            blocks.append(Block("code", "\n".join(body)))
            i += 1
            continue
        if m := re.match(r"^!\[(.*)\]\((.+)\)$", line.strip()):
            blocks.append(Block("figure", m.group(1), rows=[[m.group(2)]]))
        elif m := re.match(r"^(#{1,6})\s+(.*)$", line):
            blocks.append(Block("heading", m.group(2).strip(), level=len(m.group(1))))
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            blocks.append(Block("table", rows=rows))
            continue
        elif m := re.match(r"^\s*[-*]\s+(.*)$", line):
            blocks.append(Block("bullet", m.group(1)))
        elif m := re.match(r"^\s*(\d+)\.\s+(.*)$", line):
            blocks.append(Block("number", m.group(2), level=int(m.group(1))))
        elif re.match(r"^\[\d+\]", line):
            blocks.append(Block("reference", line.strip()))
        else:
            text = [line.strip()]
            i += 1
            while (
                i < len(lines)
                and lines[i].strip()
                and not re.match(r"^(#|\||```|!\[|\s*[-*]\s|\s*\d+\.\s|\[\d+\])", lines[i])
            ):
                text.append(lines[i].strip())
                i += 1
            blocks.append(Block("para", "".join(text)))
            continue
        i += 1
    return blocks


def split_sections(blocks: list[Block], level: int) -> Iterator[tuple[str, list[Block]]]:
    """按指定级别的标题切分章节，返回（标题，正文块）。"""
    title, body = "", []
    for block in blocks:
        if block.kind == "heading" and block.level == level:
            if title:
                yield title, body
            title, body = block.text, []
        elif title:
            body.append(block)
    if title:
        yield title, body


# ---------------------------------------------------------------- Word 排版


def set_run_font(run, name: str, size: Pt, bold: bool = False) -> None:
    run.font.name = name
    run.font.size = size
    run.font.bold = bold
    run.font.color.rgb = RGBColor(0, 0, 0)
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)


def add_inline(paragraph, text: str, size: Pt = BODY_SIZE, bold: bool = False) -> None:
    """写入一段带 **加粗** 与 `代码` 的文字。"""
    for part in re.split(r"(\*\*.+?\*\*|`.+?`)", text):
        if not part:
            continue
        if part.startswith("**"):
            set_run_font(paragraph.add_run(part[2:-2]), BODY_FONT, size, True)
        elif part.startswith("`"):
            set_run_font(paragraph.add_run(part[1:-1]), CODE_FONT, size, bold)
        else:
            set_run_font(paragraph.add_run(part), BODY_FONT, size, bold)


def format_paragraph(paragraph, indent: bool, size: Pt = BODY_SIZE) -> None:
    fmt = paragraph.paragraph_format
    body = size == BODY_SIZE
    fmt.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE if body else WD_LINE_SPACING.SINGLE
    fmt.space_before = Pt(0)
    fmt.space_after = Pt(0)
    if indent:
        fmt.first_line_indent = Pt(size.pt * 2)


def set_cell_borders(table) -> None:
    """黑色单线边框。"""
    tbl_pr = table._element.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        element = OxmlElement(f"w:{edge}")
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), "4")
        element.set(qn("w:color"), "000000")
        borders.append(element)
    tbl_pr.append(borders)


def shade(cell, color: str = "F2F2F2") -> None:
    shading = OxmlElement("w:shd")
    shading.set(qn("w:val"), "clear")
    shading.set(qn("w:fill"), color)
    cell._element.get_or_add_tcPr().append(shading)


SHORT_COLUMN = 14  # 显示宽度不超过此值（约 7 个汉字）的列不换行
CM_PER_UNIT = 0.19  # 五号字一个半角字符约 0.19 cm
CELL_PADDING_CM = 0.45
CM_PER_CODE = 0.21  # 等宽字体的一个字符略宽


def column_widths(rows: list[list[str]], width: int, total_cm: float) -> list[Cm]:
    """分配列宽：短列按内容给足宽度不换行，剩余宽度按长度分给长列。"""

    def display_width(text: str) -> int:
        text = re.sub(r"[*`]", "", text)
        return sum(2 if ord(ch) > 0x2E80 else 1 for ch in text)

    longest = []
    for c in range(width):
        cells = [r[c] for r in rows if c < len(r)]
        longest.append(max((display_width(t) for t in cells), default=1))

    code_cm = [
        max(
            (
                len(word) * CM_PER_CODE
                for r in rows
                if c < len(r)
                for word in re.findall(r"[\x21-\x7e]+", re.sub(r"[*`]", "", r[c]))
            ),
            default=0,
        )
        for c in range(width)
    ]
    fixed = {
        c: max(n * CM_PER_UNIT, code_cm[c]) + CELL_PADDING_CM
        for c, n in enumerate(longest)
        if n <= SHORT_COLUMN
    }
    flexible = [c for c in range(width) if c not in fixed]
    remaining = total_cm - sum(fixed.values())
    # 长列至少容得下表头和其中最长的英文标识符，避免从中间断行
    floors = {
        c: max(code_cm[c], display_width(rows[0][c]) * CM_PER_UNIT if c < len(rows[0]) else 0)
        + CELL_PADDING_CM
        for c in flexible
    }
    if flexible and sum(floors.values()) <= remaining * 0.9:
        widths = dict(fixed)
        pending = set(flexible)
        while pending:
            rest = total_cm - sum(widths.values())
            total = sum(min(longest[c], 60) for c in pending)
            share = {c: rest * min(longest[c], 60) / total for c in pending}
            short = {c for c in pending if share[c] < floors[c]}
            for c in short or pending:
                widths[c] = floors[c] if short else share[c]
            pending -= short or set(pending)
        return [Cm(widths[c]) for c in range(width)]
    if not flexible or remaining <= 0:
        # 列太多时按内容比例压缩，最窄的列仍容得下两个汉字
        scale = total_cm / sum(max(n, 8) for n in longest)
        return [Cm(max(n, 8) * scale) for n in longest]
    weights = {c: min(longest[c], 60) for c in flexible}
    total_weight = sum(weights.values())
    return [
        Cm(fixed[c]) if c in fixed else Cm(remaining * weights[c] / total_weight)
        for c in range(width)
    ]


def write_table(container, rows: list[list[str]], header: bool = True, total_cm: float = 15.0):
    width = max(len(r) for r in rows)
    table = container.add_table(rows=len(rows), cols=width)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_cell_borders(table)
    for c, w in enumerate(column_widths(rows, width, total_cm)):
        table.columns[c].width = w
        for cell in table.columns[c].cells:
            cell.width = w
    for r, row in enumerate(rows):
        row_pr = table.rows[r]._tr.get_or_add_trPr()
        row_pr.append(OxmlElement("w:cantSplit"))  # 一行不跨页
        if header and r == 0:
            row_pr.append(OxmlElement("w:tblHeader"))  # 跨页时重复表头
        for c in range(width):
            cell = table.cell(r, c)
            paragraph = cell.paragraphs[0]
            format_paragraph(paragraph, indent=False, size=TABLE_SIZE)
            text = row[c] if c < len(row) else ""
            add_inline(paragraph, text, TABLE_SIZE, bold=header and r == 0)
            paragraph.paragraph_format.keep_with_next = header and r == 0
            if header and r == 0:
                shade(cell)
    return table


def write_blocks(
    container, blocks: list[Block], heading_offset: int = 0, table_cm: float = 15.0
) -> None:
    """把块序列写入文档或表格单元格。"""
    for block in blocks:
        if block.kind == "heading":
            level = block.level - heading_offset
            paragraph = container.add_paragraph()
            size = {1: Pt(16), 2: Pt(14), 3: Pt(12)}.get(level, Pt(12))
            fmt = paragraph.paragraph_format
            fmt.space_before = Pt(12 if level <= 2 else 6)
            fmt.space_after = Pt(6)
            fmt.keep_with_next = True
            set_run_font(paragraph.add_run(block.text.replace("`", "")), HEADING_FONT, size, True)
        elif block.kind == "para":
            paragraph = container.add_paragraph()
            format_paragraph(paragraph, indent=not block.text.startswith("**"))
            add_inline(paragraph, block.text)
            # 表题与引出列表的短句不单独留在页末
            if block.text.startswith("**表 ") or block.text in ("说明：", "设计要点："):
                paragraph.paragraph_format.keep_with_next = True
        elif block.kind == "reference":
            paragraph = container.add_paragraph()
            format_paragraph(paragraph, indent=False, size=Pt(10.5))
            paragraph.paragraph_format.left_indent = Pt(21)
            paragraph.paragraph_format.first_line_indent = Pt(-21)
            add_inline(paragraph, block.text, Pt(10.5))
        elif block.kind in ("bullet", "number"):
            paragraph = container.add_paragraph()
            format_paragraph(paragraph, indent=False)
            paragraph.paragraph_format.left_indent = Pt(24)
            paragraph.paragraph_format.first_line_indent = Pt(-12)
            marker = "• " if block.kind == "bullet" else f"{block.level}. "
            add_inline(paragraph, marker + block.text)
        elif block.kind == "table":
            write_table(container, block.rows, total_cm=table_cm)
            if block is not blocks[-1]:
                container.add_paragraph()
        elif block.kind == "figure":
            write_figure(container, block.text, COURSE_DIR / block.rows[0][0])
        elif block.kind == "code":
            for line in block.text.splitlines():
                paragraph = container.add_paragraph()
                format_paragraph(paragraph, indent=False, size=Pt(9))
                set_run_font(paragraph.add_run(line), CODE_FONT, Pt(9))
                paragraph.runs[0]._element.rPr.rFonts.set(qn("w:eastAsia"), "新宋体")
            paragraph.paragraph_format.space_after = Pt(6)


def write_figure(container, caption: str, path: Path) -> None:
    """居中插入图片，宽不超过版心、高不超过一页、不放大到原始尺寸以上，图题置于图下方。"""
    from PIL import Image

    with Image.open(path) as image:
        width_px, height_px = image.size
        dpi = float(image.info.get("dpi", (FIGURE_DEFAULT_DPI,))[0]) or FIGURE_DEFAULT_DPI
    natural_cm = width_px / dpi * 2.54
    width_cm = min(FIGURE_MAX_CM, FIGURE_MAX_HEIGHT_CM * width_px / height_px, natural_cm)
    paragraph = container.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.keep_with_next = True
    paragraph.add_run().add_picture(str(path), width=Cm(width_cm))
    title = container.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(6)
    set_run_font(title.add_run(caption), BODY_FONT, Pt(10.5))


def new_document() -> Document:
    document = Document()
    section = document.sections[0]
    section.page_height, section.page_width = Cm(29.7), Cm(21.0)
    section.top_margin = section.bottom_margin = Cm(2.54)
    section.left_margin = section.right_margin = Cm(3.0)
    return document


def add_title(document, text: str) -> None:
    paragraph = document.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_after = Pt(18)
    set_run_font(paragraph.add_run(text), HEADING_FONT, Pt(22), True)


def build_form(blocks: list[Block], title: str) -> Document:
    """开题报告：按课程案例的表格形式，每个栏目一行标题、一行内容。"""
    document = new_document()
    add_title(document, title)
    sections = list(split_sections(blocks, level=2))
    table = document.add_table(rows=0, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_cell_borders(table)
    for name, body in sections:
        label = table.add_row().cells[0]
        shade(label)
        format_paragraph(label.paragraphs[0], indent=False, size=TABLE_SIZE)
        add_inline(label.paragraphs[0], name, Pt(11), bold=True)
        content = table.add_row().cells[0]
        content.paragraphs[0].text = ""
        write_blocks(content, body, heading_offset=1, table_cm=14.2)
        # 删掉单元格开头多余的空段落
        first = content.paragraphs[0]
        if not first.text and len(content.paragraphs) > 1:
            first._element.getparent().remove(first._element)
    return document


def build_report(blocks: list[Block], title: str) -> Document:
    """普通报告：标题 + 正文。"""
    document = new_document()
    add_title(document, title)
    body = [b for b in blocks if not (b.kind == "heading" and b.level == 1)]
    write_blocks(document, body)
    return document


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--seq", default="XX", help="学生名单中的序号，未知时为 XX")
    parser.add_argument("--group", default="", help="组号，如 301A；作业要求带组号时填写")
    parser.add_argument(
        "--only", nargs="*", default=None, help="只生成这些源文件，如 03_需求获取报告.md"
    )
    args = parser.parse_args()
    suffix = f"-{args.group}" if args.group else ""
    DIST_DIR.mkdir(exist_ok=True)
    for source_name, (category, layout) in DOCUMENTS.items():
        if args.only and source_name not in args.only:
            continue
        blocks = parse_markdown((COURSE_DIR / source_name).read_text(encoding="utf-8"))
        build = build_form if layout == "form" else build_report
        document = build(blocks, category)
        target = DIST_DIR / f"{args.seq}-{STUDENT_ID}-{STUDENT_NAME}-{category}{suffix}.docx"
        document.save(target)
        print(f"已生成 {target.relative_to(COURSE_DIR.parents[1])}")


if __name__ == "__main__":
    main()
