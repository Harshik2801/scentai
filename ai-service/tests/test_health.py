import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))

from config import Settings  # noqa: E402
from main import app  # noqa: E402
from services.llm_client import LLMClient, LLMError, get_llm_client  # noqa: E402

SETTINGS = Settings("test-key", "http://localhost:3000", ["*"], "chat-model", "vision-model")


def fake_openai(reply: str = "pong", fail: bool = False):
    create = AsyncMock(
        return_value=SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=reply))]
        )
    )
    models_list = AsyncMock(side_effect=RuntimeError("boom") if fail else None)
    return SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=create)),
        models=SimpleNamespace(list=models_list),
    )


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def test_health_returns_200_when_openai_is_reachable(monkeypatch):
    monkeypatch.setattr("main.get_llm_client", lambda: LLMClient(SETTINGS, fake_openai()))
    res = TestClient(app).get("/ai/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "openai_connected": True, "detail": None}


def test_health_returns_503_when_openai_fails(monkeypatch):
    monkeypatch.setattr(
        "main.get_llm_client", lambda: LLMClient(SETTINGS, fake_openai(fail=True))
    )
    res = TestClient(app).get("/ai/health")
    assert res.status_code == 503
    assert res.json()["openai_connected"] is False


def test_health_returns_503_when_key_missing(monkeypatch):
    def no_key():
        raise LLMError("OPENAI_API_KEY is not set")

    monkeypatch.setattr("main.get_llm_client", no_key)
    res = TestClient(app).get("/ai/health")
    assert res.status_code == 503
    assert "OPENAI_API_KEY" in res.json()["detail"]


@pytest.mark.asyncio
async def test_chat_returns_text_and_sends_system_prompt():
    fake = fake_openai("hello")
    client = LLMClient(SETTINGS, fake)
    assert await client.chat("hi", system="be brief") == "hello"
    kwargs = fake.chat.completions.create.call_args.kwargs
    assert kwargs["model"] == "chat-model"
    assert [m["role"] for m in kwargs["messages"]] == ["system", "user"]


@pytest.mark.asyncio
async def test_vision_sends_image_as_data_url():
    fake = fake_openai("a bottle")
    client = LLMClient(SETTINGS, fake)
    assert await client.vision("describe", b"\x89PNG", mime_type="image/png") == "a bottle"
    kwargs = fake.chat.completions.create.call_args.kwargs
    assert kwargs["model"] == "vision-model"
    url = kwargs["messages"][-1]["content"][1]["image_url"]["url"]
    assert url.startswith("data:image/png;base64,")


def test_missing_api_key_raises():
    with pytest.raises(LLMError):
        LLMClient(Settings("", "u", [], "m", "v"))


# Optional live test: only runs when a real key is configured.
@pytest.mark.asyncio
async def test_live_simple_prompt():
    from config import get_settings

    if not get_settings().openai_api_key:
        pytest.skip("OPENAI_API_KEY not set")
    get_llm_client.cache_clear()
    text = await get_llm_client().chat("Reply with the single word: pong", temperature=0)
    assert "pong" in text.lower()
