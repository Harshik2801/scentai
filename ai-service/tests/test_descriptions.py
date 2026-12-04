import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))

from main import app  # noqa: E402
from services.description_generator import parse_result  # noqa: E402
from services.llm_client import LLMClient, LLMError  # noqa: E402
from tests.test_health import SETTINGS, fake_openai  # noqa: E402

GOOD = {
    "title": "Midnight Oud Eau de Parfum 50ml | Woody Unisex Fragrance",
    "description": "First paragraph.\n\nSecond paragraph.",
    "tags": ["Oud", "woody", "unisex", "evening", "amber", "oud"],
    "name": "Midnight Oud",
    "brand": "Maison X",
    "notes": ["Oud", "Amber", "oud", "Vanilla"],
}
SPECS = json.dumps({"name": "Midnight Oud", "brand": "Maison X", "sizeMl": 50,
                    "notes": ["Oud", "Amber"]})
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def use_reply(monkeypatch, reply: str):
    fake = fake_openai(reply)
    monkeypatch.setattr("main.get_llm_client", lambda: LLMClient(SETTINGS, fake))
    return fake


def post(image=PNG, specs=SPECS, content_type="image/png", filename="bottle.png"):
    files = {"image": (filename, image, content_type)} if image is not None else None
    data = {"specs": specs} if specs is not None else {}
    return TestClient(app).post("/ai/descriptions", files=files, data=data)


def test_returns_title_description_and_tags(monkeypatch):
    fake = use_reply(monkeypatch, json.dumps(GOOD))
    res = post()
    assert res.status_code == 200
    body = res.json()
    assert set(body) == {"title", "description", "tags", "name", "brand", "notes"}
    assert len(body["title"]) <= 60
    assert body["tags"] == ["oud", "woody", "unisex", "evening", "amber"]  # lowercased, deduped
    kwargs = fake.chat.completions.create.call_args.kwargs
    assert kwargs["response_format"] == {"type": "json_object"}
    assert "Midnight Oud" in kwargs["messages"][-1]["content"][0]["text"]


def test_missing_image_returns_400(monkeypatch):
    use_reply(monkeypatch, json.dumps(GOOD))
    res = post(image=None)
    assert res.status_code == 400
    assert res.json() == {"error": "An image is required."}


def test_wrong_image_type_returns_400(monkeypatch):
    use_reply(monkeypatch, json.dumps(GOOD))
    res = post(image=b"GIF89a", content_type="image/gif", filename="x.gif")
    assert res.status_code == 400


def test_too_large_image_returns_400(monkeypatch):
    use_reply(monkeypatch, json.dumps(GOOD))
    res = post(image=b"0" * (5 * 1024 * 1024 + 1))
    assert res.status_code == 400
    assert "5 MB" in res.json()["error"]


@pytest.mark.parametrize("specs", ["not json", json.dumps({"sizeMl": 0}), "[]"])
def test_invalid_specs_return_400(monkeypatch, specs):
    use_reply(monkeypatch, json.dumps(GOOD))
    res = post(specs=specs)
    assert res.status_code == 400
    assert "error" in res.json()


def test_missing_specs_field_returns_400_with_error_key(monkeypatch):
    use_reply(monkeypatch, json.dumps(GOOD))
    res = post(specs=None)
    assert res.status_code == 400
    assert "error" in res.json()


def test_unusable_model_output_returns_502(monkeypatch):
    use_reply(monkeypatch, "this is not json")
    assert post().status_code == 502


def test_title_is_cut_to_60_characters_at_a_word():
    long_title = "Midnight Oud Eau de Parfum for Men and Women Luxury Woody Fragrance 50ml"
    result = parse_result(json.dumps({**GOOD, "title": long_title}))
    assert len(result.title) <= 60
    assert long_title.startswith(result.title)
    assert not result.title.endswith(" ")


@pytest.mark.parametrize("bad", [
    {**GOOD, "title": ""},
    {**GOOD, "description": "  "},
    {**GOOD, "tags": []},
    {**GOOD, "tags": "oud"},
    [1, 2],
])
def test_parse_result_rejects_incomplete_output(bad):
    with pytest.raises(LLMError):
        parse_result(json.dumps(bad))


def test_tags_are_capped_at_eight():
    tags = [f"tag{i}" for i in range(12)]
    assert len(parse_result(json.dumps({**GOOD, "tags": tags})).tags) == 8


def test_fills_name_brand_and_notes_from_the_photo(monkeypatch):
    use_reply(monkeypatch, json.dumps(GOOD))
    res = post(specs=json.dumps({}))  # nothing typed by the admin
    assert res.status_code == 200
    body = res.json()
    assert body["name"] == "Midnight Oud"
    assert body["brand"] == "Maison X"
    assert body["notes"] == ["Oud", "Amber", "Vanilla"]  # deduped, case kept


def test_admin_input_wins_over_what_the_model_read():
    from schemas import ProductSpecs

    specs = ProductSpecs(name="My Name", brand="My Brand", notes=["Rose"])
    result = parse_result(json.dumps(GOOD), specs)
    assert (result.name, result.brand, result.notes) == ("My Name", "My Brand", ["Rose"])


def test_missing_photo_facts_become_empty_not_an_error():
    reply = {k: v for k, v in GOOD.items() if k not in ("name", "brand", "notes")}
    result = parse_result(json.dumps(reply))
    assert (result.name, result.brand, result.notes) == ("", "", [])


def test_overlong_or_non_string_notes_are_dropped():
    reply = {**GOOD, "notes": ["Rose", "x" * 41, 7, None, "Musk"], "brand": "B" * 200}
    result = parse_result(json.dumps(reply))
    assert result.notes == ["Rose", "Musk"]
    assert len(result.brand) <= 60
