import json

import httpx
import pytest

from rag.chunking import MAX_CHUNK_CHARS, build_chunks, chunk_faq, chunk_policy, chunk_product
from rag.ingestion import IngestionError, fetch_source_data
from tests.rag_helpers import FAQS, POLICIES, PRODUCTS, source_data


def web_app(fail: bool = False):
    def handler(request: httpx.Request) -> httpx.Response:
        if fail:
            return httpx.Response(500)
        if request.url.path == "/api/products":
            return httpx.Response(200, json={"count": len(PRODUCTS), "products": PRODUCTS})
        if request.url.path == "/api/support-content":
            return httpx.Response(200, json={"faqs": FAQS, "policies": POLICIES})
        return httpx.Response(404)

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.mark.asyncio
async def test_ingestion_fetches_products_faqs_and_policies():
    data = await fetch_source_data("http://shop.test/", web_app())
    assert [p["slug"] for p in data.products] == ["oud-noir", "rose-petal", "citrus-sun"]
    assert len(data.faqs) == 2
    assert data.policies[0]["id"] == "returns"


@pytest.mark.asyncio
async def test_ingestion_raises_when_the_web_app_fails():
    with pytest.raises(IngestionError):
        await fetch_source_data("http://shop.test", web_app(fail=True))


def test_one_chunk_per_product_faq_and_policy_section():
    chunks = build_chunks(source_data())
    assert len(chunks["products"]) == 3
    assert len(chunks["faqs"]) == 2
    assert len(chunks["policies"]) == 2  # one policy with two sections
    ids = [c.id for group in chunks.values() for c in group]
    assert len(ids) == len(set(ids))


def test_product_chunk_holds_the_facts_and_metadata():
    chunk = chunk_product(PRODUCTS[0])
    assert chunk.id == "product:oud-noir"
    for fact in ("Oud Noir", "Maison Nuit", "$89.00", "50 ml", "oud, cedar, amber", "In stock"):
        assert fact in chunk.text
    assert chunk.metadata["type"] == "product"
    assert chunk.metadata["url"] == "/products/oud-noir"
    assert chunk.metadata["price"] == 89.0
    assert "Currently out of stock" in chunk_product(PRODUCTS[1]).text


def test_faq_and_policy_chunks_have_titles_and_links():
    faq = chunk_faq(FAQS[0])
    assert "3 to 5 business days" in faq.text
    assert faq.metadata == {"type": "faq", "title": FAQS[0]["question"], "url": "/help#faq-shipping-time"}
    first, second = chunk_policy(POLICIES[0])
    assert first.id == "policy:returns:window"
    assert first.text.startswith("Return policy: Return window.")
    assert "30 days" in first.text and "Opened" in second.text


def test_metadata_values_are_scalars_so_chroma_accepts_them():
    for group in build_chunks(source_data()).values():
        for chunk in group:
            assert all(isinstance(v, (str, int, float, bool)) for v in chunk.metadata.values())


def test_very_long_text_is_clipped():
    long = {**PRODUCTS[0], "description": "x " * 5000}
    text = chunk_product(long).text
    assert len(text) <= MAX_CHUNK_CHARS and text.endswith("...")
    json.dumps(text)  # still plain text
