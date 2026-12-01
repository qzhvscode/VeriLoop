from __future__ import annotations

import ast
import operator
from decimal import ROUND_DOWN, ROUND_HALF_UP, ROUND_UP, Decimal
from typing import Any


class ExpressionError(ValueError):
    pass


OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}
MODES = {"half_up": ROUND_HALF_UP, "down": ROUND_DOWN, "up": ROUND_UP}


def _parse_expression(
    expression: str, variables: set[str] | None, *, allow_list: bool = False
) -> ast.Expression:
    try:
        tree = ast.parse(expression, mode="eval")
    except (SyntaxError, ValueError) as exc:
        raise ExpressionError("表达式语法错误") from exc
    if sum(1 for _ in ast.walk(tree)) > 128:
        raise ExpressionError("表达式过于复杂")

    def check(node):
        if isinstance(node, ast.Constant):
            if type(node.value) in (int, float):
                try:
                    Decimal(ast.get_source_segment(expression, node))
                except Exception as exc:
                    raise ExpressionError("非法数值") from exc
                return
            if isinstance(node.value, str):
                return
        elif (
            isinstance(node, ast.Attribute)
            and isinstance(node.value, ast.Name)
            and node.value.id == "var"
            and not node.attr.startswith("_")
        ):
            name = f"var.{node.attr}"
            if variables is not None and name not in variables:
                raise ExpressionError(f"未知变量 {name}")
            return
        elif isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            check(node.operand)
            return
        elif isinstance(node, ast.BinOp) and type(node.op) in OPS:
            check(node.left)
            check(node.right)
            return
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and not node.keywords:
            if node.func.id in ("min", "max") and len(node.args) == 2:
                check(node.args[0])
                check(node.args[1])
                return
            if (
                node.func.id == "round_to"
                and len(node.args) == 3
                and isinstance(node.args[2], ast.Name)
                and node.args[2].id in MODES
            ):
                check(node.args[0])
                check(node.args[1])
                return
        raise ExpressionError("表达式包含不允许的语法")

    if allow_list and isinstance(tree.body, ast.List) and tree.body.elts:
        for element in tree.body.elts:
            check(element)
    else:
        check(tree.body)
    return tree


def validate_expression(expression: str, variables: set[str]) -> None:
    """V9 只检查语法和变量引用，不用虚构变量值试算。"""
    _parse_expression(expression, variables)


def referenced_variables(expr: str) -> set[str]:
    """Return references from a validated scalar or membership-list expression."""
    tree = _parse_expression(expr, None, allow_list=True)
    return {f"var.{node.attr}" for node in ast.walk(tree) if isinstance(node, ast.Attribute)}


def validate_assertion_type(expression: str, variables: dict[str, str], target_type: str) -> None:
    """静态校验断言值类型，避免用假数据求值或把字符串算作数值。"""
    tree = _parse_expression(expression, set(variables))
    if target_type in ("string", "enum"):
        if not isinstance(tree.body, ast.Constant) or not isinstance(tree.body.value, str):
            raise ExpressionError("字符串或枚举观察量须使用字符串字面量")
        return
    if target_type not in ("int", "decimal", "duration"):
        return

    def numeric(node: ast.AST) -> bool:
        if isinstance(node, ast.Constant):
            return type(node.value) in (int, float)
        if isinstance(node, ast.Attribute):
            return variables.get(f"var.{node.attr}") in ("int", "decimal", "duration")
        if isinstance(node, ast.UnaryOp):
            return numeric(node.operand)
        if isinstance(node, ast.BinOp):
            return numeric(node.left) and numeric(node.right)
        if isinstance(node, ast.Call):
            return all(numeric(arg) for arg in node.args[:2])
        return False

    if not numeric(tree.body):
        raise ExpressionError("数值观察量须使用数值表达式")


def evaluate_expression(expression: str, variables: dict[str, Any]) -> Any:
    """按 SPEC-001 白名单计算表达式；拒绝任意属性、函数和代码执行。"""
    tree = _parse_expression(expression, set(variables))

    def visit(node):
        if isinstance(node, ast.Constant):
            if type(node.value) in (int, float):
                source = ast.get_source_segment(expression, node)
                try:
                    return Decimal(source)
                except Exception as exc:
                    raise ExpressionError("非法数值") from exc
            if isinstance(node.value, str):
                return node.value
            raise ExpressionError("不支持的字面量")
        if (
            isinstance(node, ast.Attribute)
            and isinstance(node.value, ast.Name)
            and node.value.id == "var"
            and not node.attr.startswith("_")
        ):
            name = f"var.{node.attr}"
            if name not in variables:
                raise ExpressionError(f"未知变量 {name}")
            value = variables[name]
            if type(value) is int:
                return Decimal(value)
            if isinstance(value, float):
                raise ExpressionError("浮点输入不允许，请使用 Decimal")
            return value
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            value = visit(node.operand)
            if not isinstance(value, Decimal):
                raise ExpressionError("一元运算要求数值")
            return value if isinstance(node.op, ast.UAdd) else -value
        if isinstance(node, ast.BinOp) and type(node.op) in OPS:
            a, b = visit(node.left), visit(node.right)
            if not isinstance(a, Decimal) or not isinstance(b, Decimal):
                raise ExpressionError("算术运算要求 Decimal")
            try:
                return OPS[type(node.op)](a, b)
            except ArithmeticError as exc:
                raise ExpressionError("数值运算失败") from exc
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and not node.keywords:
            name = node.func.id
            if name in ("min", "max") and len(node.args) == 2:
                return (min if name == "min" else max)(visit(node.args[0]), visit(node.args[1]))
            if (
                name == "round_to"
                and len(node.args) == 3
                and isinstance(node.args[2], ast.Name)
                and node.args[2].id in MODES
            ):
                value, unit = visit(node.args[0]), visit(node.args[1])
                if not isinstance(value, Decimal) or not isinstance(unit, Decimal) or unit <= 0:
                    raise ExpressionError("round_to 参数无效")
                return (value / unit).quantize(Decimal(1), rounding=MODES[node.args[2].id]) * unit
        raise ExpressionError("表达式包含不允许的语法")

    try:
        return visit(tree.body)
    except (TypeError, ArithmeticError) as exc:
        raise ExpressionError("表达式参数无效") from exc
