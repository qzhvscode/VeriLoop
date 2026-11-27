"""Parse and evaluate the expression whitelist defined by SPEC-003."""

import re
from decimal import Context, Decimal, localcontext
from fractions import Fraction

_TOKEN = re.compile(
    r"\s+|'[^']*'|[0-9]+(?:\.[0-9]+)?|var\.[A-Za-z_][A-Za-z_0-9]*|[A-Za-z_]+|[-+*/(),\[\]]"
)
_ROUNDING = {"half_up", "down", "up"}


class ExpressionError(ValueError):
    """The expression is outside the contract."""


class MissingBinding(ValueError):
    """A declared variable has no value."""


class _Parser:
    def __init__(self, source: str):
        self.tokens = []
        position = 0
        while position < len(source):
            match = _TOKEN.match(source, position)
            if match is None:
                raise ExpressionError("表达式含不支持的字符")
            token = match[0]
            if not token.isspace():
                self.tokens.append(token)
            position = match.end()
        self.index = 0

    def peek(self):
        return self.tokens[self.index] if self.index < len(self.tokens) else ""

    def take(self, expected=None):
        token = self.peek()
        if not token or (expected is not None and token != expected):
            raise ExpressionError(f"需要 {expected or '操作数'}")
        self.index += 1
        return token

    def parse(self, membership):
        if membership:
            self.take("[")
            items = [self.element()]
            while self.peek() == ",":
                self.take(",")
                items.append(self.element())
            self.take("]")
            node = ("list", *items)
        else:
            node = self.element()
        if self.peek():
            raise ExpressionError("表达式存在多余内容")
        return node

    def element(self):
        if self.peek().startswith("'"):
            return ("string", self.take()[1:-1])
        return self.additive()

    def additive(self):
        return self.binary(self.product, {"+", "-"})

    def product(self):
        return self.binary(self.unary, {"*", "/"})

    def binary(self, operand, operators):
        left = operand()
        while self.peek() in operators:
            operator = self.take()
            left = (operator, left, operand())
        return left

    def unary(self):
        if self.peek() == "-":
            self.take("-")
            return ("negative", self.atom())
        return self.atom()

    def atom(self):
        token = self.take()
        if token[0].isdigit():
            return ("number", Decimal(token))
        if token.startswith("var."):
            return ("variable", token)
        if token == "(":
            result = self.additive()
            self.take(")")
            return ("group", result)
        if token not in {"min", "max", "round_to"}:
            raise ExpressionError(f"不支持的记号：{token}")
        self.take("(")
        first = self.additive()
        self.take(",")
        second = self.additive()
        if token == "round_to":
            self.take(",")
            mode = self.take()
            if mode not in _ROUNDING:
                raise ExpressionError("舍入方式无效")
            result = (token, first, second, mode)
        else:
            result = (token, first, second)
        self.take(")")
        return result


def _numeric(value):
    if isinstance(value, Fraction):
        return value
    if isinstance(value, Decimal) and value.is_finite():
        return Fraction(value)
    raise ExpressionError("数值运算需要有限 Decimal")


def render_value(value):
    """Display decimal fractions exactly and repeating fractions as ratios."""
    if not isinstance(value, Fraction):
        return str(value)
    denominator = value.denominator
    for factor in (2, 5):
        while denominator % factor == 0:
            denominator //= factor
    if denominator != 1:
        return str(value)
    precision = len(str(abs(value.numerator))) + value.denominator.bit_length() + 1
    with localcontext(Context(prec=precision)):
        return format(Decimal(value.numerator) / Decimal(value.denominator), "f")


def _evaluate(node, types, bindings):
    operator, *args = node
    if operator in {"number", "string"}:
        return args[0]
    if operator == "variable":
        name = args[0]
        if name not in types:
            raise ExpressionError(f"未声明变量 {name}")
        if name not in bindings:
            raise MissingBinding(f"缺少变量取值 {name}")
        value = bindings[name]
        if types[name] in {"int", "decimal", "duration"}:
            return _numeric(Decimal(value))
        if types[name] in {"enum", "string"}:
            return value
        raise ExpressionError(f"表达式不支持变量类型 {types[name]}")
    if operator == "list":
        return [_evaluate(item, types, bindings) for item in args]
    left = _numeric(_evaluate(args[0], types, bindings))
    if operator == "group":
        return left
    if operator == "negative":
        return -left
    right = _numeric(_evaluate(args[1], types, bindings))
    match operator:
        case "+":
            return left + right
        case "-":
            return left - right
        case "*":
            return left * right
        case "/":
            return left / right
        case "min":
            return min(left, right)
        case "max":
            return max(left, right)
        case "round_to":
            if right <= 0:
                raise ExpressionError("舍入单位必须大于零")
            quotient = left / right
            digits, remainder = divmod(abs(quotient.numerator), quotient.denominator)
            mode = args[2]
            if (mode == "up" and remainder) or (
                mode == "half_up" and 2 * remainder >= quotient.denominator
            ):
                digits += 1
            return (-digits if quotient < 0 else digits) * right
    raise ExpressionError("不支持的运算")


def evaluate(source: str, membership: bool, types: dict[str, str], bindings: dict[str, str]):
    """Read Decimal operands and preserve exact quotients until explicit rounding."""
    try:
        node = _Parser(source).parse(membership)
        return _evaluate(node, types, bindings)
    except (ArithmeticError, RecursionError) as exc:
        raise ExpressionError("表达式无法进行数值运算") from exc
