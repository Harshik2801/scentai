"""Retrieval: embed the question, search every collection, merge, keep the best few."""
import asyncio

from rag.embedding import Embedder
from rag.models import COLLECTIONS, Hit
from rag.vector_store import VectorStore

TOP_K = 5


async def retrieve(
    query: str, embedder: Embedder, store: VectorStore, top_k: int = TOP_K
) -> list[Hit]:
    """Best `top_k` chunks across products, FAQs and policies, highest score first."""
    vector = await embedder.embed_one(query)
    per_collection = await asyncio.gather(
        *(asyncio.to_thread(store.query, name, vector, top_k) for name in COLLECTIONS)
    )
    merged = [hit for hits in per_collection for hit in hits]
    merged.sort(key=lambda h: h.score, reverse=True)
    return merged[:top_k]
