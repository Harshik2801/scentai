import asyncio

from rag.chunking import build_chunks
from rag.models import Chunk, Hit
from rag.reranking import rerank
from rag.retrieval import retrieve
from rag.embedding import Embedder
from tests.rag_helpers import FakeLLM, fake_vector, llm, source_data, store  # noqa: F401


def fill(store):
    chunks = build_chunks(source_data())
    for name, group in chunks.items():
        store.add(name, group, [fake_vector(c.text) for c in group])


def test_store_add_query_returns_the_relevant_chunk_first(store):
    fill(store)
    hits = store.query("products", fake_vector("woody perfume for men"), 3)
    assert hits[0].id == "product:oud-noir"
    assert hits[0].score > hits[-1].score
    assert hits[0].metadata["type"] == "product"
    assert 0.0 <= hits[0].score <= 1.0 and hits[0].collection == "products"


def test_store_add_twice_overwrites_and_stats_count(store):
    fill(store)
    fill(store)
    assert store.stats() == {"products": 3, "faqs": 2, "policies": 2}


def test_store_query_on_empty_collection_and_clear(store):
    assert store.query("faqs", fake_vector("shipping"), 5) == []
    fill(store)
    store.clear("faqs")
    assert store.stats()["faqs"] == 0 and store.stats()["products"] == 3
    store.clear()
    assert sum(store.stats().values()) == 0


def test_store_delete_and_ids(store):
    fill(store)
    store.delete("products", ["product:oud-noir"])
    assert store.ids("products") == {"product:rose-petal", "product:citrus-sun"}


def test_retrieval_merges_collections_and_respects_top_k(store, llm):
    fill(store)
    embedder = Embedder(llm, pause_seconds=0)
    hits = asyncio.run(retrieve("how long does shipping take", embedder, store, top_k=5))
    assert len(hits) == 5
    assert [h.score for h in hits] == sorted((h.score for h in hits), reverse=True)
    assert hits[0].id == "faq:shipping-time"
    assert {h.collection for h in hits} > {"faqs"}  # more than one collection present


def hit(id, text, score, title=""):
    return Hit(id=id, text=text, metadata={"title": title}, collection="products", score=score)


def test_rerank_removes_duplicates_by_id_and_text():
    hits = [
        hit("a", "Rose perfume", 0.5),
        hit("a", "Rose perfume", 0.4),          # same id
        hit("b", "rose   PERFUME!", 0.45),      # same text after normalising
        hit("c", "Citrus perfume", 0.3),
    ]
    result = rerank("perfume", hits, top_k=5)
    assert [h.id for h in result] == ["a", "c"]  # "a" keeps its best score, "b" is dropped


def test_rerank_keyword_match_can_overtake_a_slightly_better_score():
    hits = [
        hit("vague", "A pleasant scent for any day.", 0.52),
        hit("exact", "Woody fragrance with cedar.", 0.50, title="Cedar Wood"),
    ]
    result = rerank("woody fragrance", hits)
    assert result[0].id == "exact"
    assert result[0].final_score > result[1].final_score
    assert result[0].score == 0.50  # raw similarity is kept for the relevance check


def test_rerank_normalises_and_limits_to_top_three():
    hits = [hit(str(i), f"unique text number {i}", 0.1 * i) for i in range(1, 7)]
    result = rerank("zzz", hits)
    assert len(result) == 3
    assert [h.id for h in result] == ["6", "5", "4"]
    assert result[0].final_score == 1.0


def test_rerank_handles_empty_and_single_hit():
    assert rerank("anything", []) == []
    assert rerank("anything", [hit("a", "x text", 0.4)])[0].final_score == 1.0
