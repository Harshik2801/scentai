"""Reranking: normalise scores, drop duplicates, boost chunks that contain the query's words."""
import re
from dataclasses import replace

from rag.models import Hit

TOP_K = 3
# Added to the 0..1 normalised score, scaled by the share of query keywords found.
KEYWORD_BOOST = 0.3

STOPWORDS = frozenset(
    """a about an and any are as at be but by can do does for from have how i in is it me my
    of on or our so that the there this to under us was we what when where which who will
    with you your""".split()
)


def keywords(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {w for w in words if w not in STOPWORDS and len(w) > 2}


def _norm_text(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def rerank(query: str, hits: list[Hit], top_k: int = TOP_K) -> list[Hit]:
    # 1. Deduplicate by id and by identical text, keeping the highest raw score.
    best: dict[str, Hit] = {}
    for hit in sorted(hits, key=lambda h: h.score, reverse=True):
        best.setdefault(hit.id, hit)
    unique: dict[str, Hit] = {}
    for hit in best.values():
        unique.setdefault(_norm_text(hit.text), hit)
    candidates = list(unique.values())
    if not candidates:
        return []

    # 2. Normalise scores to 0..1 by dividing by the best score, so the top chunk is 1.0 and
    #    a near-tie stays a near-tie. (Min-max would stretch a 0.02 gap into a full 1.0 gap,
    #    which lets a keyword boost override real similarity.)
    high = max(h.score for h in candidates)

    # 3. Boost by the share of query keywords that appear in the chunk's title or text.
    wanted = keywords(query)
    scored = []
    for hit in candidates:
        normalised = max(hit.score, 0.0) / high if high > 0 else 0.0
        present = keywords(f"{hit.metadata.get('title', '')} {hit.text}")
        share = len(wanted & present) / len(wanted) if wanted else 0.0
        scored.append(replace(hit, final_score=normalised + KEYWORD_BOOST * share))
    scored.sort(key=lambda h: h.final_score, reverse=True)
    return scored[:top_k]
