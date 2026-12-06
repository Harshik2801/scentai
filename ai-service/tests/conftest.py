"""Shared pytest setup for the AI service tests."""

import sys
from dataclasses import replace
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))


@pytest.fixture(autouse=True)
def no_service_key_by_default(monkeypatch):
    """The developer's real .env holds an API key. Tests call the app without sending one, so
    switch the key off for them. The tests in test_auth.py set their own key."""
    import main

    real = main.get_settings
    monkeypatch.setattr(main, "get_settings", lambda: replace(real(), service_api_key=""))
