"""ChromaDB wrapper: one collection per content type, cosine similarity, our own vectors."""
import chromadb

from rag.models import COLLECTIONS, Chunk, Hit


class VectorStore:
    """Synchronous (ChromaDB is). Async code calls it through asyncio.to_thread."""

    def __init__(self, client: "chromadb.api.ClientAPI | None" = None, path: str = ""):
        if client is None:
            client = chromadb.PersistentClient(path=path)
        self._client = client
        self._collections = {
            name: client.get_or_create_collection(
                name,
                # We supply embeddings ourselves (OpenAI), so Chroma must not download or
                # run its own default model.
                embedding_function=None,
                configuration={"hnsw": {"space": "cosine"}},
            )
            for name in COLLECTIONS
        }

    def add(self, collection: str, chunks: list[Chunk], embeddings: list[list[float]]) -> None:
        """Insert chunks, or overwrite the ones that already exist with the same id."""
        if not chunks:
            return
        if len(chunks) != len(embeddings):
            raise ValueError("chunks and embeddings must have the same length")
        self._collections[collection].upsert(
            ids=[c.id for c in chunks],
            documents=[c.text for c in chunks],
            metadatas=[c.metadata for c in chunks],
            embeddings=embeddings,
        )

    def query(self, collection: str, embedding: list[float], n_results: int = 5) -> list[Hit]:
        """Closest chunks first. `score` = cosine similarity (1 minus Chroma's distance)."""
        col = self._collections[collection]
        n = min(n_results, col.count())
        if n == 0:
            return []
        res = col.query(
            query_embeddings=[embedding],
            n_results=n,
            include=["documents", "metadatas", "distances"],
        )
        return [
            Hit(id=i, text=doc, metadata=dict(meta or {}), collection=collection, score=1 - dist)
            for i, doc, meta, dist in zip(
                res["ids"][0], res["documents"][0], res["metadatas"][0], res["distances"][0]
            )
        ]

    def all(self, collection: str) -> list[Hit]:
        """Every chunk in a collection (for structured filtering over a small catalog)."""
        res = self._collections[collection].get(include=["documents", "metadatas"])
        return [
            Hit(id=i, text=doc, metadata=dict(meta or {}), collection=collection, score=1.0)
            for i, doc, meta in zip(res["ids"], res["documents"], res["metadatas"])
        ]

    def ids(self, collection: str) -> set[str]:
        return set(self._collections[collection].get(include=[])["ids"])

    def delete(self, collection: str, ids: list[str]) -> None:
        if ids:
            self._collections[collection].delete(ids=ids)

    def clear(self, collection: str | None = None) -> None:
        """Remove every chunk from one collection, or from all of them."""
        for name in [collection] if collection else list(COLLECTIONS):
            col = self._collections[name]
            existing = col.get(include=[])["ids"]
            if existing:
                col.delete(ids=existing)

    def stats(self) -> dict[str, int]:
        return {name: col.count() for name, col in self._collections.items()}
