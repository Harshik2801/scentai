import pytest

from rag.ingestion import SourceData
from rag.pipeline import NO_INFO_ANSWER
from tests.rag_helpers import FakeLLM, make_pipeline, source_data, store  # noqa: F401


@pytest.mark.asyncio
async def test_index_all_stores_every_chunk(store):
    pipeline = make_pipeline(FakeLLM(), store)
    assert await pipeline.index_all() == {"products": 3, "faqs": 2, "policies": 2}


@pytest.mark.asyncio
async def test_reindex_removes_chunks_that_no_longer_exist(store):
    data = source_data()
    current = {"data": data}

    async def fetch():
        return current["data"]

    pipeline = make_pipeline(FakeLLM(), store, fetch)
    await pipeline.index_all()
    current["data"] = SourceData(products=data.products[:1], faqs=[], policies=data.policies)
    assert await pipeline.index_all() == {"products": 1, "faqs": 0, "policies": 2}


@pytest.mark.asyncio
async def test_failed_reindex_keeps_the_old_index(store):
    ok = make_pipeline(FakeLLM(), store)
    await ok.index_all()

    async def broken():
        raise RuntimeError("web app down")

    with pytest.raises(RuntimeError):
        await make_pipeline(FakeLLM(), store, broken).index_all()
    assert store.stats()["products"] == 3


@pytest.mark.asyncio
async def test_question_about_perfumes_for_men_cites_the_mens_perfume(store):
    llm = FakeLLM()
    pipeline = make_pipeline(llm, store)
    result = await pipeline.answer("What perfumes do you have for men?")
    assert result.sources and result.sources[0].id == "product:oud-noir"
    assert result.sources[0].url == "/products/oud-noir"
    assert "product:oud-noir" in llm.chat_calls[0]["prompt"] or "Oud Noir" in llm.chat_calls[0]["prompt"]
    assert "[1] (product) Oud Noir" in llm.chat_calls[0]["prompt"]


@pytest.mark.asyncio
async def test_return_policy_question_puts_the_policy_first(store):
    llm = FakeLLM()
    result = await make_pipeline(llm, store).answer("What is your return policy?")
    assert result.sources[0].type == "policy"
    assert result.sources[0].url == "/help#policy-returns"
    assert "30 days" in llm.chat_calls[0]["prompt"]


@pytest.mark.asyncio
async def test_shipping_question_cites_the_faq(store):
    result = await make_pipeline(FakeLLM(), store).answer("How long does shipping take?")
    assert result.sources[0].id == "faq:shipping-time"


@pytest.mark.asyncio
async def test_first_question_builds_the_index_when_the_store_is_empty(store):
    llm = FakeLLM()
    await make_pipeline(llm, store).answer("How long does shipping take?")
    assert store.stats()["faqs"] == 2


@pytest.mark.asyncio
async def test_unrelated_question_gets_the_polite_fallback_without_calling_the_model(store):
    llm = FakeLLM()
    result = await make_pipeline(llm, store).answer("Who won the football world cup?")
    assert result.answer == NO_INFO_ANSWER
    assert result.sources == []
    assert llm.chat_calls == []


@pytest.mark.asyncio
async def test_history_is_passed_to_the_model(store):
    llm = FakeLLM()
    history = [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello!"}]
    await make_pipeline(llm, store).answer("How long does shipping take?", history)
    assert [m["content"] for m in llm.chat_calls[0]["history"]] == ["Hi", "Hello!"]


@pytest.mark.asyncio
async def test_price_question_gets_every_matching_product_and_a_note(store):
    llm = FakeLLM()
    await make_pipeline(llm, store).answer("Which perfumes do you have under $100?")
    prompt = llm.chat_calls[0]["prompt"]
    assert "Oud Noir" in prompt and "Citrus Sun" in prompt
    assert "exactly 2 product(s) matching: under $100" in prompt
    # Rose Petal costs $120. Similarity search may find it, but it must not reach the model,
    # where it could be presented as a match.
    assert "Rose Petal" not in prompt


@pytest.mark.asyncio
async def test_conditions_nothing_meets_are_reported_to_the_model(store):
    llm = FakeLLM()
    await make_pipeline(llm, store).answer("Do you have a floral perfume under $50?")
    assert "NO product in the catalog matches: floral, under $50" in llm.chat_calls[0]["prompt"]


@pytest.mark.asyncio
async def test_markdown_in_the_reply_is_removed(store):
    llm = FakeLLM('{"answer": "**Oud Noir** - see [here](/products/oud-noir)", "sources": [1]}')
    result = await make_pipeline(llm, store).answer("Woody perfume for men?")
    assert result.answer == "Oud Noir - see here"
