"""Shared fakes for the RAG tests: no network, no OpenAI, a real (in-memory) ChromaDB."""
import hashlib
import json
import re
from types import SimpleNamespace

import chromadb
import pytest

from rag.embedding import Embedder
from rag.ingestion import SourceData
from rag.pipeline import RagPipeline
from rag.vector_store import VectorStore

DIM = 128
STOP = {"the", "a", "an", "is", "are", "do", "you", "what", "for", "of", "and", "to", "your", "i"}


def fake_vector(text: str) -> list[float]:
    """Bag-of-words hashed into DIM buckets, unit length: texts sharing words are close."""
    vec = [0.0] * DIM
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        word = word.rstrip("s")  # crude stemming: "returns" and "return" match
        if word in STOP or not word:
            continue
        vec[int(hashlib.md5(word.encode()).hexdigest(), 16) % DIM] += 1.0
    norm = sum(v * v for v in vec) ** 0.5 or 1.0
    return [v / norm for v in vec]


class FakeLLM:
    """Stands in for LLMClient: hashed embeddings, and a chat reply that cites item 1."""

    def __init__(self, reply=None):
        self.reply = reply
        self.chat_calls: list[dict] = []
        self.embed_calls = 0

    async def embed(self, texts):
        self.embed_calls += 1
        return [fake_vector(t) for t in texts]

    async def chat(self, prompt, **kwargs):
        self.chat_calls.append({"prompt": prompt, **kwargs})
        if self.reply is not None:
            return self.reply
        return json.dumps({"answer": "Here is what I found.", "sources": [1]})


PRODUCTS = [
    {
        "slug": "oud-noir", "name": "Oud Noir", "brand": "Maison Nuit", "priceCents": 8900,
        "sizeMl": 50, "stock": 4, "gender": "men", "genderName": "Men", "rating": 4.6,
        "reviewCount": 12, "notes": ["oud", "cedar", "amber"],
        "category": {"name": "Woody"},
        "description": "A dark woody fragrance for men with smoky oud and cedar.",
    },
    {
        "slug": "rose-petal", "name": "Rose Petal", "brand": "Flora", "priceCents": 12000,
        "sizeMl": 100, "stock": 0, "gender": "women", "genderName": "Women", "rating": 4.2,
        "reviewCount": 8, "notes": ["rose", "peony"],
        "category": {"name": "Floral"},
        "description": "A soft floral bouquet of rose and peony for women.",
    },
    {
        "slug": "citrus-sun", "name": "Citrus Sun", "brand": "Agrume", "priceCents": 6500,
        "sizeMl": 30, "stock": 9, "gender": "unisex", "genderName": "Unisex", "rating": 4.0,
        "reviewCount": 3, "notes": ["lemon", "bergamot"],
        "category": {"name": "Fresh"},
        "description": "A bright unisex citrus scent with lemon and bergamot.",
    },
]
FAQS = [
    {"id": "shipping-time", "question": "How long does shipping take?",
     "answer": "Standard shipping takes 3 to 5 business days."},
    {"id": "payment", "question": "Which payment methods do you accept?",
     "answer": "This demo shop uses a mock checkout and takes no real payments."},
]
POLICIES = [
    {"id": "returns", "title": "Return policy", "sections": [
        {"id": "window", "heading": "Return window",
         "body": "You can return unopened perfume within 30 days for a full refund."},
        {"id": "opened", "heading": "Opened bottles",
         "body": "Opened bottles cannot be returned unless they are faulty."},
    ]},
]


def source_data() -> SourceData:
    return SourceData(products=PRODUCTS, faqs=FAQS, policies=POLICIES)


@pytest.fixture
def store():
    s = VectorStore(client=chromadb.EphemeralClient())
    s.clear()  # EphemeralClient shares memory inside one process
    yield s
    s.clear()


@pytest.fixture
def llm():
    return FakeLLM()


def make_pipeline(llm, store, fetch=None, min_similarity=0.2) -> RagPipeline:
    async def default_fetch():
        return source_data()

    return RagPipeline(
        llm, store, fetch or default_fetch, Embedder(llm, pause_seconds=0), min_similarity
    )


def fake_openai_embeddings(dim: int = 1536):
    """Mimics AsyncOpenAI().embeddings.create, returning shuffled items to test ordering."""
    calls: list[list[str]] = []

    async def create(model, input):
        calls.append(list(input))
        items = [
            SimpleNamespace(index=i, embedding=[float(i + 1)] + [0.0] * (dim - 1))
            for i in range(len(input))
        ]
        return SimpleNamespace(data=list(reversed(items)))

    return SimpleNamespace(embeddings=SimpleNamespace(create=create)), calls
