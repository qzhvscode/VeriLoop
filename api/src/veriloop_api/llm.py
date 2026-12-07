"""兼容 OpenAI 协议的大模型适配器（ADR-006）。配置只来自环境变量，密钥不写日志、不入库、不返回。"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field

import httpx

from veriloop.adapters.script_compiler import LLMReply, LLMUnavailable


@dataclass(frozen=True)
class LLMSettings:
    provider: str
    base_url: str
    model: str
    api_key: str = field(repr=False)


def load_llm_settings(env: Mapping[str, str] | None = None) -> LLMSettings | None:
    """读取 `VL_LLM_*`。未配置密钥时返回 None，表示离线模式（UC09 扩展 2a）。"""
    env = os.environ if env is None else env
    key = env.get("VL_LLM_API_KEY", "").strip()
    if not key:
        return None
    return LLMSettings(
        provider=env.get("VL_LLM_PROVIDER", "").strip() or "openai-compatible",
        base_url=env.get("VL_LLM_BASE_URL", "").strip() or "https://api.deepseek.com",
        model=env.get("VL_LLM_MODEL", "").strip() or "deepseek-chat",
        api_key=key,
    )


class OpenAICompatibleLLM:
    """调用 `POST {base_url}/chat/completions`。任何失败都转为不含原始响应的 `LLMUnavailable`。"""

    def __init__(
        self,
        settings: LLMSettings,
        *,
        timeout: float = 60.0,
        transport: httpx.BaseTransport | None = None,
    ):
        self.provider = settings.provider
        self.model = settings.model
        self._settings = settings
        self._timeout = timeout
        self._transport = transport

    def __repr__(self) -> str:
        return f"OpenAICompatibleLLM(provider={self.provider!r}, model={self.model!r})"

    def complete(self, system: str, user: str, *, temperature: float) -> LLMReply:
        try:
            with httpx.Client(
                base_url=self._settings.base_url, timeout=self._timeout, transport=self._transport
            ) as client:
                response = client.post(
                    "/chat/completions",
                    headers={"Authorization": f"Bearer {self._settings.api_key}"},
                    json={
                        "model": self.model,
                        "temperature": temperature,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system},
                            {"role": "user", "content": user},
                        ],
                    },
                )
        except httpx.HTTPError:
            # 不串联原异常：httpx 的异常说明可能带请求信息，避免密钥进入日志。
            raise LLMUnavailable("大模型服务不可用") from None
        if response.status_code != 200:
            raise LLMUnavailable(f"大模型服务返回 HTTP {response.status_code}")
        try:
            body = response.json()
            text = body["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError):
            raise LLMUnavailable("大模型服务响应格式无法识别") from None
        if not isinstance(text, str):
            raise LLMUnavailable("大模型服务响应格式无法识别")
        usage = body.get("usage") if isinstance(body, dict) else None
        usage = usage if isinstance(usage, dict) else {}
        return LLMReply(
            text=text,
            input_tokens=_count(usage.get("prompt_tokens")),
            output_tokens=_count(usage.get("completion_tokens")),
        )


def _count(value) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None
