"""Embeddings through the LLM client: one text or many, in batches with a short pause."""
import asyncio

from services.llm_client import LLMClient, LLMError

# text-embedding-3-small returns 1536 numbers per text.
EMBEDDING_DIM = 1536
# The API accepts up to 2048 inputs per request; smaller batches keep requests light.
BATCH_SIZE = 64


class Embedder:
    def __init__(
        self, llm: LLMClient, batch_size: int = BATCH_SIZE, pause_seconds: float = 0.2
    ):
        self._llm = llm
        self._batch_size = batch_size
        # Simple rate limit: wait between batches so a big re-index cannot burst past the
        # account's requests-per-minute limit.
        self._pause = pause_seconds

    async def embed_one(self, text: str) -> list[float]:
        return (await self.embed_batch([text]))[0]

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            if start:
                await asyncio.sleep(self._pause)
            # The API rejects empty input, so send a space instead.
            batch = [t if t.strip() else " " for t in texts[start : start + self._batch_size]]
            result = await self._llm.embed(batch)
            if len(result) != len(batch):
                raise LLMError("Embedding service returned the wrong number of vectors")
            vectors.extend(result)
        return vectors
