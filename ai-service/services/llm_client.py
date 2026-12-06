"""Thin wrapper around the OpenAI SDK: text chat, vision, and a connection check."""

import base64
from functools import lru_cache

from openai import AsyncOpenAI

from config import Settings, get_settings


class LLMError(Exception):
    """Raised for configuration problems or failed OpenAI calls."""


class LLMClient:
    def __init__(self, settings: Settings, client: AsyncOpenAI | None = None):
        if client is None and not settings.openai_api_key:
            raise LLMError("OPENAI_API_KEY is not set")
        self._settings = settings
        # Short timeout and few retries so a slow API cannot hang a request.
        self._client = client or AsyncOpenAI(
            api_key=settings.openai_api_key, timeout=30.0, max_retries=2
        )

    async def chat(
        self,
        prompt: str,
        *,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.7,
        json_mode: bool = False,
        history: list[dict] | None = None,
    ) -> str:
        """Send one user prompt (plus optional system prompt), return the text.

        `history` is earlier {"role", "content"} turns, placed between the system prompt
        and the new prompt.
        """
        messages: list[dict] = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.extend(history or [])
        messages.append({"role": "user", "content": prompt})
        return await self._complete(
            messages, model or self._settings.chat_model, temperature, json_mode
        )

    async def vision(
        self,
        prompt: str,
        image: bytes,
        *,
        mime_type: str = "image/jpeg",
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.7,
        json_mode: bool = False,
    ) -> str:
        """Send an image plus text to a vision-capable model, return the text."""
        data_url = f"data:{mime_type};base64,{base64.b64encode(image).decode()}"
        messages: list[dict] = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append(
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            }
        )
        return await self._complete(
            messages, model or self._settings.vision_model, temperature, json_mode
        )

    async def embed(self, texts: list[str]) -> list[list[float]]:
        """Embed texts in one request; vectors come back in the same order as `texts`."""
        if not texts:
            return []
        try:
            response = await self._client.embeddings.create(
                model=self._settings.embedding_model, input=texts
            )
        except Exception as exc:
            raise LLMError(f"OpenAI embedding request failed: {type(exc).__name__}") from exc
        # The API tags each vector with its input position; sort so order is guaranteed.
        return [item.embedding for item in sorted(response.data, key=lambda d: d.index)]

    async def check_connection(self) -> None:
        """Cheap authenticated call (lists models, uses no tokens). Raises LLMError."""
        try:
            await self._client.models.list()
        except Exception as exc:  # SDK raises several error types
            raise LLMError(f"OpenAI connection failed: {type(exc).__name__}") from exc

    async def _complete(
        self, messages: list[dict], model: str, temperature: float, json_mode: bool
    ) -> str:
        kwargs: dict = {"model": model, "messages": messages, "temperature": temperature}
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        try:
            response = await self._client.chat.completions.create(**kwargs)
        except Exception as exc:
            raise LLMError(f"OpenAI request failed: {type(exc).__name__}") from exc
        return response.choices[0].message.content or ""


@lru_cache
def get_llm_client() -> LLMClient:
    """FastAPI dependency. Tests override it with app.dependency_overrides."""
    return LLMClient(get_settings())
