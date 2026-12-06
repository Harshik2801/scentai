"""Orchestration: index_all() fills the vector store, answer() runs retrieve, rerank, generate."""
import asyncio
import logging
from functools import lru_cache
from typing import Awaitable, Callable

from config import get_settings
from rag.account import account_note, order_hits, wants_account
from rag.chunking import build_chunks
from rag.embedding import Embedder
from rag.generation import generate_answer
from rag.ingestion import SourceData, fetch_source_data
from rag.models import COLLECTIONS, Answer
from rag.reranking import rerank
from rag.retrieval import retrieve
from rag.vector_store import VectorStore
from schemas import AccountContext
from services.llm_client import LLMClient, get_llm_client

log = logging.getLogger("uvicorn.error")

NO_INFO_ANSWER = (
    "Sorry, I do not have information about that. I can help with our perfumes, "
    "shipping, returns, payment and your order."
)

Fetcher = Callable[[], Awaitable[SourceData]]


class RagPipeline:
    def __init__(
        self,
        llm: LLMClient,
        store: VectorStore,
        fetch: Fetcher,
        embedder: Embedder | None = None,
        min_similarity: float = 0.3,
    ):
        self._llm = llm
        self._store = store
        self._fetch = fetch
        self._embedder = embedder or Embedder(llm)
        self._min_similarity = min_similarity
        # One index run at a time: two overlapping runs would waste embedding calls.
        self._index_lock = asyncio.Lock()

    async def index_all(self) -> dict[str, int]:
        """Rebuild the index from the web app's current data. Returns chunks per collection.

        New chunks are written first and stale ones deleted afterwards, so a failure
        halfway (for example an OpenAI error) leaves the old index usable.
        """
        async with self._index_lock:
            chunks = build_chunks(await self._fetch())
            embedded = {}
            for name in COLLECTIONS:
                embedded[name] = await self._embedder.embed_batch([c.text for c in chunks[name]])
            for name in COLLECTIONS:
                await asyncio.to_thread(self._store.add, name, chunks[name], embedded[name])
                stale = await asyncio.to_thread(self._store.ids, name) - {c.id for c in chunks[name]}
                await asyncio.to_thread(self._store.delete, name, sorted(stale))
            stats = await asyncio.to_thread(self._store.stats)
            log.info("RAG index rebuilt: %s", stats)
            return stats

    async def answer(
        self,
        query: str,
        history: list[dict] | None = None,
        account: AccountContext | None = None,
    ) -> Answer:
        history = history or []
        account = account or AccountContext()
        if sum((await asyncio.to_thread(self._store.stats)).values()) == 0:
            await self.index_all()  # first question after a fresh start
        search_text = _search_text(query, history)
        hits = rerank(search_text, await retrieve(search_text, self._embedder, self._store))
        # Shop knowledge counts only when it is similar enough to the question.
        relevant = bool(hits) and max(h.score for h in hits) >= self._min_similarity
        items = hits if relevant else []
        # The customer's own orders are added only for order questions. They carry no
        # similarity score, so this is a separate path from the relevance check above.
        about_orders = wants_account(query, history)
        if about_orders:
            items = order_hits(account) + items
        if not items and not about_orders:
            # Nothing in the shop's own data matches: do not ask the model to improvise.
            return Answer(answer=NO_INFO_ANSWER, sources=[])
        note = account_note(account) if about_orders else ""
        return await generate_answer(self._llm, query, items, history, note)


def _search_text(query: str, history: list[dict]) -> str:
    """Short follow-ups ("add it to my cart") say nothing on their own, so search with the
    assistant's previous message as well."""
    if history and len(query.split()) <= 6:
        previous = next((m["content"] for m in reversed(history) if m.get("role") == "assistant"), "")
        if previous:
            return f"{previous[:300]} {query}"
    return query

@lru_cache
def get_pipeline() -> RagPipeline:
    """FastAPI dependency. Tests replace it."""
    settings = get_settings()
    llm = get_llm_client()
    return RagPipeline(
        llm,
        VectorStore(path=settings.chroma_dir),
        lambda: fetch_source_data(settings.nextjs_api_url),
        min_similarity=settings.rag_min_similarity,
    )
