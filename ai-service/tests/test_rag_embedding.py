import pytest

from config import Settings
from rag.embedding import EMBEDDING_DIM, Embedder
from services.llm_client import LLMClient, LLMError
from tests.rag_helpers import fake_openai_embeddings

SETTINGS = Settings("k", "http://x", ["*"], "chat", "vision")


@pytest.mark.asyncio
async def test_embed_one_returns_a_1536_dimension_vector():
    client, _ = fake_openai_embeddings()
    vector = await Embedder(LLMClient(SETTINGS, client)).embed_one("woody perfume")
    assert len(vector) == EMBEDDING_DIM == 1536


@pytest.mark.asyncio
async def test_batches_are_split_and_order_is_kept():
    client, calls = fake_openai_embeddings()
    embedder = Embedder(LLMClient(SETTINGS, client), batch_size=2, pause_seconds=0)
    vectors = await embedder.embed_batch(["a", "b", "c", "d", "e"])
    assert [len(c) for c in calls] == [2, 2, 1]
    # The fake returns each batch reversed; the first number of each vector is its position.
    assert [v[0] for v in vectors] == [1.0, 2.0, 1.0, 2.0, 1.0]
    assert all(len(v) == 1536 for v in vectors)


@pytest.mark.asyncio
async def test_empty_text_is_replaced_and_empty_list_makes_no_call():
    client, calls = fake_openai_embeddings()
    embedder = Embedder(LLMClient(SETTINGS, client), pause_seconds=0)
    assert await embedder.embed_batch([]) == []
    await embedder.embed_batch(["", "x"])
    assert calls == [[" ", "x"]]


@pytest.mark.asyncio
async def test_openai_failure_becomes_llm_error():
    async def boom(**_):
        raise RuntimeError("down")

    from types import SimpleNamespace

    client = SimpleNamespace(embeddings=SimpleNamespace(create=boom))
    with pytest.raises(LLMError):
        await Embedder(LLMClient(SETTINGS, client)).embed_one("x")
