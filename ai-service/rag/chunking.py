"""Turn source data into chunks: 1 product, 1 FAQ answer, or 1 policy section per chunk."""
from rag.ingestion import SourceData
from rag.models import FAQS, POLICIES, PRODUCTS, Chunk

# Keeps one very long description from dominating a chunk (and the embedding request).
MAX_CHUNK_CHARS = 2000


def _clip(text: str) -> str:
    text = " ".join(text.split())
    return text if len(text) <= MAX_CHUNK_CHARS else text[: MAX_CHUNK_CHARS - 3] + "..."


def chunk_product(p: dict) -> Chunk:
    price = p["priceCents"] / 100
    notes = ", ".join(p.get("notes") or [])
    category = (p.get("category") or {}).get("name", "")
    gender = p.get("genderName") or p.get("gender") or ""
    rating = f"{p.get('rating', 0):.1f} out of 5 ({p.get('reviewCount', 0)} reviews)"
    parts = [
        f"{p['name']} by {p['brand']}.",
        f"Category: {category}." if category else "",
        f"For: {gender}." if gender else "",
        f"Size: {p['sizeMl']} ml.",
        f"Price: ${price:.2f}.",
        f"Rating: {rating}.",
        f"Scent notes: {notes}." if notes else "",
        "In stock." if p.get("stock", 0) > 0 else "Currently out of stock.",
        f"Description: {p.get('description', '')}",
    ]
    return Chunk(
        id=f"product:{p['slug']}",
        text=_clip(" ".join(x for x in parts if x)),
        metadata={
            "type": "product",
            "title": f"{p['name']} ({p['brand']})",
            "url": f"/products/{p['slug']}",
            "brand": p["brand"],
            "category": category,
            "gender": str(p.get("gender") or ""),
            "price": price,
            # Used by structured filtering (rag/catalog_filter.py). Chroma accepts only
            # scalars, so the notes list is stored as one "|"-separated string.
            "name": p["name"],
            "notes": "|".join(p.get("notes") or []),
            "size_ml": int(p["sizeMl"]),
            "in_stock": p.get("stock", 0) > 0,
        },
    )


def chunk_faq(f: dict) -> Chunk:
    return Chunk(
        id=f"faq:{f['id']}",
        text=_clip(f"Question: {f['question']} Answer: {f['answer']}"),
        metadata={
            "type": "faq",
            "title": f["question"],
            "url": f"/help#faq-{f['id']}",
        },
    )


def chunk_policy(policy: dict) -> list[Chunk]:
    """One chunk per section, each carrying its policy title for context."""
    chunks = []
    for section in policy.get("sections") or []:
        title = f"{policy['title']}: {section['heading']}"
        chunks.append(
            Chunk(
                id=f"policy:{policy['id']}:{section['id']}",
                text=_clip(f"{title}. {section['body']}"),
                metadata={
                    "type": "policy",
                    "title": title,
                    "url": f"/help#policy-{policy['id']}",
                },
            )
        )
    return chunks


def build_chunks(data: SourceData) -> dict[str, list[Chunk]]:
    """Chunks grouped by vector-store collection."""
    return {
        PRODUCTS: [chunk_product(p) for p in data.products],
        FAQS: [chunk_faq(f) for f in data.faqs],
        POLICIES: [c for policy in data.policies for c in chunk_policy(policy)],
    }
