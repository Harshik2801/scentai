from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

import main
from main import app

KEY = "test-secret-key-123"


@pytest.fixture
def secured(monkeypatch):
    """The service as it runs with AI_SERVICE_API_KEY set."""
    base = main.get_settings()
    monkeypatch.setattr(main, "get_settings", lambda: replace(base, service_api_key=KEY))


# These routes are all under /ai/ and must all be protected. Health is protected too: it
# makes an OpenAI call, so an open one could be used to burn the key's rate limit.
PROTECTED = [
    ("get", "/ai/health"),
    ("post", "/ai/sentiment"),
    ("post", "/ai/descriptions"),
    ("post", "/ai/pricing/suggest"),
    ("post", "/ai/pricing/suggest-batch"),
    ("post", "/ai/pricing/retrain"),
]


@pytest.mark.parametrize("method,path", PROTECTED)
def test_requests_without_the_key_are_rejected(secured, method, path):
    res = getattr(TestClient(app), method)(path)
    assert res.status_code == 401
    assert res.json() == {"error": "Unauthorized."}


@pytest.mark.parametrize("sent", ["", "wrong", KEY + "x", KEY[:-1], KEY.upper()])
def test_a_wrong_key_is_rejected(secured, sent):
    res = TestClient(app).post("/ai/pricing/suggest-batch", json={"products": []}, headers={"X-API-Key": sent})
    assert res.status_code == 401


def test_the_right_key_is_accepted(secured):
    res = TestClient(app).post(
        "/ai/pricing/suggest-batch", json={"products": []}, headers={"X-API-Key": KEY}
    )
    assert res.status_code == 200


def test_the_key_is_not_accepted_from_the_query_string_or_a_cookie(secured):
    client = TestClient(app)
    assert client.post(f"/ai/pricing/suggest-batch?api_key={KEY}", json={"products": []}).status_code == 401
    client.cookies.set("X-API-Key", KEY)
    assert client.post("/ai/pricing/suggest-batch", json={"products": []}).status_code == 401


def test_cors_preflight_is_not_blocked(secured):
    res = TestClient(app).options(
        "/ai/pricing/suggest",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    assert res.status_code != 401


def test_routes_outside_ai_are_not_affected(secured):
    assert TestClient(app).get("/openapi.json").status_code == 200


def test_without_a_configured_key_the_service_stays_open():
    # conftest switches the key off, like a fresh checkout with an empty AI_SERVICE_API_KEY
    res = TestClient(app).post("/ai/pricing/suggest-batch", json={"products": []})
    assert res.status_code == 200


def test_settings_read_the_key_from_the_environment(monkeypatch):
    from config import get_settings

    monkeypatch.setenv("AI_SERVICE_API_KEY", "  abc  ")
    get_settings.cache_clear()
    try:
        assert get_settings().service_api_key == "abc"
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()
