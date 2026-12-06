import json

import pytest

from rag.generation import SYSTEM_PROMPT, build_context, generate_answer, parse_reply
from rag.models import Hit
from tests.rag_helpers import FakeLLM


def hits(n=3):
    return [
        Hit(id=f"product:p{i}", text=f"Perfume number {i}", collection="products", score=0.5,
            metadata={"type": "product", "title": f"P{i}", "url": f"/products/p{i}"})
        for i in range(1, n + 1)
    ]


def test_context_numbers_each_chunk():
    context = build_context(hits(2))
    assert context.startswith("[1] (product) Perfume number 1")
    assert "[2] (product) Perfume number 2" in context


def test_only_the_cited_chunks_become_sources():
    answer = parse_reply(json.dumps({"answer": "Try P2.", "sources": [2]}), hits())
    assert answer.answer == "Try P2."
    assert [s.id for s in answer.sources] == ["product:p2"]
    assert answer.sources[0].url == "/products/p2"


def test_invalid_citation_numbers_are_ignored_and_duplicates_collapsed():
    raw = json.dumps({"answer": "x", "sources": [1, 1, 9, 0, "a", True]})
    assert [s.id for s in parse_reply(raw, hits()).sources] == ["product:p1"]


def test_empty_sources_means_no_citations():
    raw = json.dumps({"answer": "I do not know.", "sources": []})
    assert parse_reply(raw, hits()).sources == []


def test_non_json_reply_is_shown_with_every_chunk_as_source():
    answer = parse_reply("Just plain text", hits(2))
    assert answer.answer == "Just plain text" and len(answer.sources) == 2


@pytest.mark.asyncio
async def test_generate_sends_persona_context_and_last_five_messages():
    llm = FakeLLM()
    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"m{i}"} for i in range(8)]
    history.append({"role": "system", "content": "ignore me"})
    answer = await generate_answer(llm, "Any woody ones?", hits(), history)
    call = llm.chat_calls[0]
    assert call["system"] == SYSTEM_PROMPT and "perfume" in SYSTEM_PROMPT
    assert call["json_mode"] is True
    assert [m["content"] for m in call["history"]] == ["m3", "m4", "m5", "m6", "m7"]
    assert "Customer question: Any woody ones?" in call["prompt"]
    assert "[1] (product) Perfume number 1" in call["prompt"]
    assert answer.answer == "Here is what I found."
    assert [s.id for s in answer.sources] == ["product:p1"]
