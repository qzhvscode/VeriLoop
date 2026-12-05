"""SPEC-009：接口脚本的静态检查（S1～S7）与确定性执行。

本模块只依赖领域模型。被测系统特有的内容（接口白名单、夹具）由调用方注入，
见 `veriloop.adapters.trainlab_script`。脚本只负责准备、发请求和读取观察量，
判定仍由 M2 按基线预期完成（ADR-004）。
"""

from __future__ import annotations

import contextlib
import json
import posixpath
import re
from collections.abc import Collection, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any, Protocol
from urllib.parse import unquote

from veriloop.execution import PrepProblem
from veriloop.model.execution import Actual, Evidence, Prep, PrepStep
from veriloop.model.schema import TestCase
from veriloop.model.script import (
    CompiledScript,
    CountObservation,
    DiffObservation,
    DirectObservation,
    ObservationSource,
    ScriptIssue,
    ScriptStep,
)

PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z_]+)\.([^{}\s]+)\s*\}\}")
_WHOLE_PLACEHOLDER = re.compile(r"^\{\{\s*([A-Za-z_]+)\.([^{}\s]+)\s*\}\}$")
_HOST_PORT = re.compile(r"^[A-Za-z0-9.-]+:\d+(/|$)")
_SEGMENT = "[^/?#%\\\\]+"


@dataclass(frozen=True)
class Route:
    """白名单中的一条接口：方法加路径模板，模板中的 `{name}` 匹配一个路径段。"""

    method: str
    template: str

    def matches(self, method: str, path: str) -> bool:
        if method != self.method:
            return False
        pattern = re.escape(self.template)
        pattern = re.sub(r"\\\{[A-Za-z_]+\\\}", lambda _: _SEGMENT, pattern)
        return re.fullmatch(pattern, path) is not None


@dataclass(frozen=True)
class FixtureValue:
    """可被 `{{fixture.name}}` 引用的夹具值。`variable` 非空时，执行器把它写进 `bindings`。"""

    value: Any
    meaning: str
    variable: str | None = None


def allowed(routes: Sequence[Route], method: str, path: str) -> bool:
    return any(route.matches(method, path) for route in routes)


# ---------------------------------------------------------------------------
# 静态检查
# ---------------------------------------------------------------------------


def _strings(value: Any, path: str) -> Iterator[tuple[str, str]]:
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict):
        for key, item in value.items():
            yield from _strings(item, f"{path}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from _strings(item, f"{path}[{index}]")


def _leaves(value: Any, path: str) -> Iterator[tuple[str, Any]]:
    if isinstance(value, dict):
        for key, item in value.items():
            yield from _leaves(item, f"{path}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from _leaves(item, f"{path}[{index}]")
    else:
        yield path, value


def _step_paths(script: CompiledScript) -> list[tuple[str, ScriptStep]]:
    counters: dict[str, int] = {}
    result = []
    for phase, step in script.steps():
        if phase == "request":
            result.append(("request", step))
            continue
        index = counters.get(phase, 0)
        counters[phase] = index + 1
        result.append((f"{phase}[{index}]", step))
    return result


def _sources(script: CompiledScript) -> Iterator[tuple[str, ObservationSource]]:
    for index, item in enumerate(script.observe):
        base = f"observe[{index}]"
        if isinstance(item, DirectObservation):
            yield base, item
        elif isinstance(item, DiffObservation):
            for position, source in enumerate(item.diff):
                yield f"{base}.diff[{position}]", source
        elif isinstance(item, CountObservation):
            yield f"{base}.count", item.count


def _same_literal(leaf: Any, raw: str) -> bool:
    if isinstance(leaf, bool) or leaf is None:
        return False
    if isinstance(leaf, str):
        return leaf.strip() == raw.strip()
    if isinstance(leaf, int | float):
        try:
            return Decimal(str(leaf)) == Decimal(raw)
        except InvalidOperation:
            return False
    return False


def check_script(
    script: CompiledScript,
    case: TestCase,
    observation_ids: Collection[str],
    *,
    routes: Sequence[Route],
    fixtures: Collection[str],
) -> list[ScriptIssue]:
    """按 SPEC-009 第 4 节检查一份结构合法的脚本，返回全部问题；空列表表示通过。

    Args:
        script: 已通过 Pydantic 结构校验的脚本。
        case: 被编译的用例。
        observation_ids: 基线模型中声明的观察量编号。
        routes: 被测系统接口白名单（业务接口和允许的测试接口）。
        fixtures: 已登记、可以被 `{{fixture.…}}` 引用的夹具名。
    """
    issues: list[ScriptIssue] = []

    def issue(rule: str, path: str, message: str) -> None:
        issues.append(ScriptIssue(rule=rule, path=path, message=message))

    steps = _step_paths(script)

    # S1：脚本内部引用一致。
    if script.case_id != case.id:
        issue("S1", "case_id", f"脚本的用例编号 {script.case_id} 与被编译的用例 {case.id} 不一致")
    seen_names: dict[str, str] = {}
    for path, step in steps:
        if step.name == "request":
            issue("S1", f"{path}.name", "步骤不得取名为 request")
        if step.name in seen_names:
            issue("S1", f"{path}.name", f"步骤名 {step.name} 与 {seen_names[step.name]} 重复")
        else:
            seen_names[step.name] = path
    readable = {step.name for step in [*script.before, *script.after]}
    for path, source in _sources(script):
        if source.source != "request" and source.source not in readable:
            issue(
                "S1",
                f"{path}.from",
                f"来源 {source.source} 既不是 request，也不是 before 或 after 中的步骤名",
            )

    # S2、S7：方法与路径在白名单中，只写相对路径。
    for path, step in steps:
        template = PLACEHOLDER.sub("_", step.path)
        if not step.path.startswith("/") or step.path.startswith("//"):
            issue("S7", f"{path}.path", "路径必须以单个 / 开头，不得写主机名")
        elif not allowed(routes, step.method, template):
            issue("S2", f"{path}.path", f"{step.method} {step.path} 不在接口白名单中")
    for where, text in _strings(script.dump(), "$"):
        if "://" in text or _HOST_PORT.match(text):
            issue("S7", where, "脚本中不得出现绝对 URL、主机名或端口")

    # S3：读取观察量的步骤只能用 GET。
    for phase, group in (("before", script.before), ("after", script.after)):
        for index, step in enumerate(group):
            if step.method != "GET":
                issue("S3", f"{phase}[{index}].method", f"{phase} 中只允许 GET")

    # S4：用例输入必须以占位符引用，不得写成字面量。
    sending = [
        (path, step) for path, step in steps if path == "request" or path.startswith("setup")
    ]
    referenced: set[str] = set()
    for path, step in sending:
        payload = {"path": step.path, "params": step.params or {}, "json": step.body or {}}
        for _, text in _strings(payload, path):
            for kind, name in PLACEHOLDER.findall(text):
                if kind == "inputs":
                    referenced.add(name)
    for variable, raw in case.inputs.items():
        if variable not in referenced:
            issue("S4", "request", f"用例输入 {variable} 没有在 setup 或 request 中以占位符引用")
        for path, step in sending:
            leaves = [
                *_leaves(step.params or {}, f"{path}.params"),
                *_leaves(step.body or {}, f"{path}.json"),
            ]
            segments = [(f"{path}.path", segment) for segment in step.path.split("/") if segment]
            for where, leaf in [*leaves, *segments]:
                if _same_literal(leaf, raw):
                    issue("S4", where, f"直接写出了输入 {variable} 的取值 {raw}，应改用占位符")

    # S5：占位符引用的夹具已登记，saved 变量在引用前已保存。
    saved: set[str] = set()
    for path, step in steps:
        payload = {"path": step.path, "params": step.params or {}, "json": step.body or {}}
        for where, text in _strings(payload, path):
            for kind, name in PLACEHOLDER.findall(text):
                if kind == "fixture" and name not in fixtures:
                    issue("S5", where, f"夹具 {name} 未登记")
                elif kind == "saved" and name not in saved:
                    issue("S5", where, f"变量 {name} 在引用之前没有保存")
                elif kind == "inputs" and name not in case.inputs:
                    issue("S5", where, f"用例中没有输入 {name}")
                elif kind not in {"fixture", "saved", "inputs"}:
                    issue("S5", where, f"未知的占位符类别 {kind}")
        saved.update(step.save)

    # S6：观察量都已声明，且不重复。
    targets: set[str] = set()
    for index, item in enumerate(script.observe):
        if item.target not in observation_ids:
            issue("S6", f"observe[{index}].target", f"观察量 {item.target} 未在模型中声明")
        if item.target in targets:
            issue("S6", f"observe[{index}].target", f"观察量 {item.target} 重复出现")
        targets.add(item.target)
    return issues


# ---------------------------------------------------------------------------
# 执行
# ---------------------------------------------------------------------------


class ScriptResponse(Protocol):
    status_code: int
    text: str

    def json(self) -> Any: ...


class ScriptClient(Protocol):
    def request(self, method: str, url: str, **kwargs: Any) -> ScriptResponse: ...


class _Unresolved(Exception):
    pass


def normalize_path(path: str) -> str | None:
    """解码百分号编码并去掉 `.`、`..` 段；出现主机名、反斜杠、查询串时返回 None。"""
    decoded = path
    for _ in range(3):
        step = unquote(decoded)
        if step == decoded:
            break
        decoded = step
    if "%" in decoded or "\\" in decoded or "?" in decoded or "#" in decoded:
        return None
    if not decoded.startswith("/") or decoded.startswith("//") or "://" in decoded:
        return None
    normalized = posixpath.normpath(decoded)
    return normalized if normalized.startswith("/") and not normalized.startswith("//") else None


def _pointer(document: Any, pointer: str) -> Any:
    """RFC 6901 JSON 指针。取不到值时抛出 KeyError。"""
    if pointer == "":
        return document
    if not pointer.startswith("/"):
        raise KeyError(pointer)
    current = document
    for raw in pointer[1:].split("/"):
        token = raw.replace("~1", "/").replace("~0", "~")
        if isinstance(current, dict) and token in current:
            current = current[token]
        elif isinstance(current, list) and token.isdigit() and int(token) < len(current):
            current = current[int(token)]
        else:
            raise KeyError(pointer)
    return current


def _text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, dict | list):
        return json.dumps(value, ensure_ascii=False, sort_keys=True)
    return str(value)


def _number(value: Any) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        raise ValueError("不是数值")
    amount = Decimal(str(value))
    if not amount.is_finite():
        raise ValueError("不是有限数值")
    return amount


@dataclass
class ScriptState:
    """一条用例执行期间的变量与各步骤响应。"""

    script: CompiledScript
    saved: dict[str, Any] = field(default_factory=dict)
    responses: dict[str, Any] = field(default_factory=dict)
    evidence: list[Evidence] = field(default_factory=list)


class ScriptTarget:
    """按已批准的脚本准备并执行用例，实现 `ExecutionTarget`（SPEC-009 第 7 节）。"""

    def __init__(
        self,
        client: ScriptClient,
        scripts: Mapping[str, CompiledScript],
        *,
        routes: Sequence[Route],
        fixtures: Mapping[str, FixtureValue],
        transport_error: type[Exception],
        timeout_error: type[Exception],
    ):
        self._client = client
        self._scripts = scripts
        self._routes = routes
        self._fixtures = fixtures
        self._transport_error = transport_error
        self._timeout_error = timeout_error

    # 占位符 --------------------------------------------------------------

    def _lookup(self, case: TestCase, state: ScriptState, kind: str, name: str) -> Any:
        if kind == "inputs" and name in case.inputs:
            return case.inputs[name]
        if kind == "fixture" and name in self._fixtures:
            return self._fixtures[name].value
        if kind == "saved" and name in state.saved:
            return state.saved[name]
        raise _Unresolved(f"{{{{{kind}.{name}}}}}")

    def _resolve(self, value: Any, case: TestCase, state: ScriptState, *, whole: bool) -> Any:
        """替换占位符。整个字符串只是一个占位符时保留原值类型；输入值若是规范整数则转为整数。"""
        if isinstance(value, dict):
            return {k: self._resolve(v, case, state, whole=whole) for k, v in value.items()}
        if isinstance(value, list):
            return [self._resolve(v, case, state, whole=whole) for v in value]
        if not isinstance(value, str):
            return value
        match = _WHOLE_PLACEHOLDER.match(value)
        if whole and match:
            kind, name = match.groups()
            resolved = self._lookup(case, state, kind, name)
            if kind == "inputs" and re.fullmatch(r"-?(0|[1-9][0-9]*)", resolved):
                return int(resolved)
            return resolved
        return PLACEHOLDER.sub(
            lambda m: str(_text(self._lookup(case, state, m.group(1), m.group(2))) or ""), value
        )

    # 发送 ----------------------------------------------------------------

    def _send(
        self, case: TestCase, state: ScriptState, step: ScriptStep
    ) -> tuple[ScriptResponse, Any, Evidence]:
        """替换占位符、复查白名单后发送一步请求。

        Raises:
            PrepProblem: 占位符无法解析，或替换后的路径不在白名单中（请求不发出）。
            transport_error / timeout_error: 由注入的客户端抛出。
        """
        try:
            raw_path = self._resolve(step.path, case, state, whole=False)
            params = self._resolve(step.params, case, state, whole=True) if step.params else None
            body = self._resolve(step.body, case, state, whole=True) if step.body else None
        except _Unresolved as exc:
            raise PrepProblem(step.name, "precondition_unmet", f"占位符无法解析：{exc}") from exc
        path = normalize_path(raw_path)
        if path is None:
            raise PrepProblem(step.name, "precondition_unmet", "运行时复查不通过（S7）：路径无效")
        if not allowed(self._routes, step.method, path):
            raise PrepProblem(
                step.name,
                "precondition_unmet",
                f"运行时复查不通过（S2）：{step.method} {path} 不在接口白名单中",
            )
        kwargs: dict[str, Any] = {}
        if params:
            kwargs["params"] = params
        if body is not None:
            kwargs["json"] = body
        response = self._client.request(step.method, path, **kwargs)
        try:
            document = response.json()
        except ValueError:
            document = response.text
        evidence = Evidence(
            method=step.method,
            path=path,
            request=body if body is not None else (params or {}),
            status_code=response.status_code,
            response=document,
        )
        return response, document, evidence

    def _save(self, step: ScriptStep, state: ScriptState, document: Any) -> None:
        for name, pointer in step.save.items():
            try:
                state.saved[name] = _pointer(document, pointer)
            except KeyError as exc:
                raise PrepProblem(
                    step.name, "precondition_unmet", f"无法从响应中取得 saved.{name}"
                ) from exc

    # ExecutionTarget ---------------------------------------------------------

    def prepare(self, case: TestCase, prep: Prep) -> ScriptState:
        """执行 setup 步骤，并把引用到的、对应模型变量的夹具写进 bindings。"""
        script = self._scripts[case.id]
        state = ScriptState(script=script)
        for _, step in script.steps():
            payload = {"path": step.path, "params": step.params or {}, "json": step.body or {}}
            for _, text in _strings(payload, "$"):
                for kind, name in PLACEHOLDER.findall(text):
                    fixture = self._fixtures.get(name) if kind == "fixture" else None
                    if fixture and fixture.variable:
                        prep.bindings[fixture.variable] = _text(fixture.value) or ""
        for step in script.setup:
            try:
                response, document, _ = self._send(case, state, step)
            except self._transport_error as exc:
                prep.steps.append(PrepStep(name=step.name, ok=False, detail="传输失败"))
                raise PrepProblem(step.name, "environment_error", "传输失败") from exc
            ok = 200 <= response.status_code < 300
            prep.steps.append(
                PrepStep(name=step.name, ok=ok, detail=f"HTTP {response.status_code}")
            )
            if not ok:
                path = step.path
                business_callback = path.startswith("/__test__/payment-callback") and (
                    response.status_code in {409, 422}
                )
                testing = path.startswith("/__test__/") and not business_callback
                kind = (
                    "environment_error"
                    if testing or response.status_code >= 500
                    else "precondition_unmet"
                )
                raise PrepProblem(step.name, kind, f"HTTP {response.status_code}")
            self._save(step, state, document)
        return state

    def _read(self, case: TestCase, state: ScriptState, step: ScriptStep) -> None:
        try:
            _, document, evidence = self._send(case, state, step)
        except self._transport_error:
            return
        state.evidence.append(evidence)
        if 200 <= evidence.status_code < 300:
            state.responses[step.name] = document
            with contextlib.suppress(PrepProblem):
                self._save(step, state, document)

    def _value(self, state: ScriptState, source: ObservationSource) -> Any:
        if source.source not in state.responses:
            raise KeyError(source.source)
        return _pointer(state.responses[source.source], source.pointer)

    def observe(self, case: TestCase, fixture: ScriptState, prep: Prep) -> Actual:
        """执行 before、被测请求、after，并按 observe 计算观察量；取不到的观察量不出现。"""
        state = fixture
        script = state.script
        for step in script.before:
            self._read(case, state, step)
        try:
            response, document, evidence = self._send(case, state, script.request)
        except self._timeout_error:
            return Actual(transport="timeout", evidence=state.evidence)
        except self._transport_error:
            return Actual(transport="error", evidence=state.evidence)
        state.evidence.append(evidence)
        state.responses["request"] = document
        with contextlib.suppress(PrepProblem):
            self._save(script.request, state, document)
        for step in script.after:
            self._read(case, state, step)
        observed: dict[str, str | None] = {}
        for item in script.observe:
            try:
                if isinstance(item, DirectObservation):
                    observed[item.target] = _text(self._value(state, item))
                elif isinstance(item, DiffObservation):
                    first, second = (_number(self._value(state, s)) for s in item.diff)
                    observed[item.target] = _text(_plain(first - second))
                else:
                    value = self._value(state, item.count)
                    if not isinstance(value, list):
                        continue
                    observed[item.target] = str(len(value))
            except (KeyError, ValueError, InvalidOperation):
                continue
        body = document if isinstance(document, dict) else {}
        code = body.get("code")
        return Actual(
            transport="ok",
            http_status=response.status_code,
            error_code=code if isinstance(code, str) else None,
            observed=observed,
            evidence=state.evidence,
        )


def _plain(amount: Decimal) -> int | Decimal:
    return int(amount) if amount == amount.to_integral_value() else amount.normalize()
