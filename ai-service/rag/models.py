"""Plain data types passed between the RAG stages."""
from dataclasses import dataclass, field

# One vector-store collection per kind of source content.
PRODUCTS = "products"
FAQS = "faqs"
POLICIES = "policies"
COLLECTIONS = (PRODUCTS, FAQS, POLICIES)


@dataclass(frozen=True)
class Chunk:
    """A piece of text that is embedded and stored. `id` is stable so re-indexing overwrites."""

    id: str
    text: str
    # Scalars only (str, int, float, bool): ChromaDB rejects lists and nested values.
    metadata: dict = field(default_factory=dict)


@dataclass(frozen=True)
class Hit:
    """A stored chunk returned for a query. `score` is cosine similarity (1 = identical)."""

    id: str
    text: str
    metadata: dict
    collection: str
    score: float
    # Set by reranking: normalised score plus keyword boost. Unset (0) before that.
    final_score: float = 0.0


@dataclass(frozen=True)
class Source:
    """What the customer sees as a citation under an answer."""

    id: str
    type: str
    title: str
    url: str


@dataclass(frozen=True)
class Action:
    """Something the customer can confirm with a button. The ids come from OUR data (never from
    text the model wrote): the model only picks a numbered context item."""

    type: str  # "add_to_cart" | "order" | "cancel_order"
    product_slug: str = ""
    order_id: str = ""
    quantity: int = 1


@dataclass(frozen=True)
class Answer:
    answer: str
    sources: list[Source]
    actions: list[Action] = field(default_factory=list)
